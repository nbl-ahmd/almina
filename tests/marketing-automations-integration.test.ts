import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoClient, type Document } from 'mongodb';
import { readAutomations, runAutomations, saveAutomations } from '../apps/api/src/modules/marketing/automations';
import { processMarketingJob } from '../apps/api/src/modules/marketing/worker';
import { emailHash } from '../apps/api/src/modules/notifications/provider';

const uri = process.env.COMMERCE_TEST_URI, day = 86400000;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');
test('automatic offer emails reach only customers who asked, once, and never twice in a week', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('automations_' + randomUUID().replaceAll('-', '')), before = { ...process.env };
  Object.assign(process.env, { MARKETING_EMAIL_ENABLED: 'true', RESEND_MARKETING_API_KEY: 're_synthetic_only', EMAIL_MARKETING_DOMAIN: 'news.example.invalid', EMAIL_REPLY_TO: 'sales@example.invalid', EMAIL_PUBLIC_API_ORIGIN: 'https://api.example.invalid', MARKETING_POSTAL_ADDRESS: 'Synthetic address' });
  const start = new Date('2027-03-01T08:00:00Z'), at = (days: number) => new Date(start.getTime() + days * day);
  const welcomeId = randomUUID(), winbackId = randomUUID(), jobs = db.collection<Document & { _id: string }>('marketing_jobs');
  const person = (name: string, extra: Document) => ({ email: `${name}@example.invalid`, emailHash: emailHash(`${name}@example.invalid`), ...extra });
  const order = (name: string, createdAt: Date, status = 'delivered', extra: Document = {}) => ({ schemaVersion: 2, ...extra, customerEmailKey: `${name}@example.invalid`, customer: { email: `${name}@example.invalid` }, status, createdAt });
  const queuedFor = async () => (await jobs.find({ state: 'queued' }).toArray()).map(row => `${String(row._id).split(':')[1]}:${row.to.split('@')[0]}`).sort();
  try {
    await db.collection<Document & { _id: string }>('marketing_templates').insertMany([{ _id: welcomeId, revision: 1, subject: 'Welcome', html: '<body>Hi</body>' }, { _id: winbackId, revision: 1, subject: 'We miss you', html: '<body>Hi</body>' }]);
    await db.collection('customers').insertMany([
      person('early', { marketingEmail: true, marketingEmailUpdatedAt: at(-3) }),
      person('new', { marketingEmail: true, marketingEmailUpdatedAt: at(0.5) }),
      person('refused', { marketingEmail: false, marketingEmailUpdatedAt: at(0.5) }),
      person('blocked', { marketingEmail: true, disabled: true, marketingEmailUpdatedAt: at(0.5) }),
      person('quiet', { marketingEmail: true, marketingEmailUpdatedAt: at(-200) }),
      person('quiet-no', { marketingEmail: false }),
      person('recent', { marketingEmail: true, marketingEmailUpdatedAt: at(-200) }),
      person('returned', { marketingEmail: true, marketingEmailUpdatedAt: at(-200) }),
    ]);
    await db.collection('orders').insertMany([order('quiet', at(-70)), order('quiet-no', at(-70)), order('returned', at(-90)), order('recent', at(-10)), order('returned', at(-5)), order('early', at(-70), 'cancelled'), order('early', at(-70), 'pending', { payment: { state: 'awaiting_payment' } }), order('early', at(-70), 'delivered', { payment: { testMode: true } })]);
    const off = { revision: 0, welcome: { enabled: false, templateId: null }, winback: { enabled: false, templateId: null, days: 60 } };
    await t.test('nothing is sent until an email is switched on with a saved template', async () => {
      assert.deepEqual(await readAutomations(db), off);
      assert.equal(await runAutomations(db, start), 0);
      await assert.rejects(saveAutomations(db, { ...off, welcome: { enabled: true, templateId: null } }, 'a'), { code: 'INVALID_REQUEST' });
      await assert.rejects(saveAutomations(db, { ...off, welcome: { enabled: true, templateId: randomUUID() } }, 'a'), { code: 'INVALID_REQUEST' });
      const saved = await saveAutomations(db, { revision: 0, welcome: { enabled: true, templateId: welcomeId }, winback: { enabled: true, templateId: winbackId, days: 60 } }, 'a', start);
      assert.equal(saved.revision, 1);
      await assert.rejects(saveAutomations(db, off, 'a'), { code: 'IDEMPOTENCY_CONFLICT' });
    });
    await t.test('welcomes only new sign-ups, and misses only customers who agreed and stopped ordering', async () => {
      assert.equal(await runAutomations(db, at(1)), 2);
      assert.deepEqual(await queuedFor(), ['welcome:new', 'winback:quiet']);
      assert.equal(await runAutomations(db, at(1)), 0);
    });
    await t.test('permission is checked again at sending, and a later no wins', async () => {
      await db.collection('customers').updateOne({ email: 'quiet@example.invalid' }, { $set: { marketingEmail: false } });
      const sent: string[] = [];
      const send = async (_db: unknown, input: { to: string; html: string }) => { sent.push(input.to); assert.match(input.html, /unsubscribe/i); return 'p-' + sent.length; };
      while (await processMarketingJob(db, send)) { /* drain */ }
      assert.deepEqual(sent, ['new@example.invalid']);
    });
    await t.test('a second offer email waits a week and is not repeated for the same order', async () => {
      await db.collection('orders').insertOne(order('new', at(-80)));
      assert.equal(await runAutomations(db, at(3)), 0);
      assert.equal(await runAutomations(db, at(9)), 1);
      assert.deepEqual(await queuedFor(), ['winback:new']);
      assert.equal(await runAutomations(db, at(20)), 0);
    });
    await t.test('without a sending service nothing is queued', async () => {
      delete process.env.MARKETING_EMAIL_ENABLED;
      await jobs.deleteMany({});
      assert.equal(await runAutomations(db, at(9)), 0);
    });
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
    await db.dropDatabase(); await client.close();
  }
});
