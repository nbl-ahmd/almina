import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { customerListQuerySchema, customerListSchema } from '@almina/contracts';
import { readCustomers, readOrderSource } from '../apps/api/src/modules/growth/customer-list';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');
test('the customer list shows who signed in, what they bought and where they came from, and nothing secret', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('customer_list_' + randomUUID().replaceAll('-', '')), now = new Date('2026-12-27T08:00:00.000Z');
  t.after(async () => { await db.dropDatabase(); await client.close(); });
  const ago = (days: number) => new Date(now.getTime() - days * 86400000);
  await db.collection('customers').insertMany([
    { email: 'buyer@example.invalid', name: 'Buyer', mobile: '+971501234567', provider: 'email', googleSub: 'google-secret', createdAt: ago(40), lastLoginAt: ago(1), marketingEmail: true, addresses: [{ address: 'private street' }] },
    { email: 'looker@example.invalid', provider: 'email', createdAt: ago(2), lastLoginAt: ago(2), emailHash: 'hash-secret' },
    { email: 'closed@example.invalid', provider: 'email', createdAt: ago(2), lastLoginAt: ago(0), disabled: true },
  ]);
  const plain = new ObjectId(), chat = new ObjectId();
  const order = (id: ObjectId, totalMinor: number, status = 'pending', extra = {}) => ({ _id: id, schemaVersion: 2, customerEmailKey: 'buyer@example.invalid', status, totals: { totalMinor }, createdAt: ago(1), ...extra });
  await db.collection('orders').insertMany([order(plain, 1000), order(new ObjectId(), 9900, 'cancelled'), order(new ObjectId(), 5000, 'pending', { payment: { testMode: true } }), order(chat, 11400, 'dispatched', { marketingAttribution: { source: 'chatgpt.com', note: 'ignored' } })]);
  await db.collection('customer_reminders').insertOne({ state: 'waiting', expiresAt: ago(-5) });

  const list = customerListSchema.parse(await readCustomers(db, customerListQuerySchema.parse({}), now));
  assert.deepEqual(list.summary, { customers: 2, newThisWeek: 1, signedInThisWeek: 2, emailOffers: 1, whatsappOffers: 0, waitingReminders: 1 });
  assert.deepEqual(list.items.map(item => [item.email, item.provider, item.orders, item.spentMinor, item.lastOrderSource?.source ?? null]),
    [['buyer@example.invalid', 'google', 2, 12400, 'chatgpt.com'], ['looker@example.invalid', 'email', 0, 0, null]]);
  for (const secret of ['google-secret', 'hash-secret', 'private street', 'ignored']) assert.ok(!JSON.stringify(list).includes(secret), secret);

  const emails = async (query: object) => (await readCustomers(db, customerListQuerySchema.parse(query), now)).items.map(item => item.email);
  assert.deepEqual(await emails({ show: 'no-order' }), ['looker@example.invalid']);
  assert.deepEqual(await emails({ show: 'ordered' }), ['buyer@example.invalid']);
  assert.deepEqual(await emails({ show: 'offers' }), ['buyer@example.invalid']);
  assert.deepEqual(await emails({ q: '+97150' }), ['buyer@example.invalid']);
  assert.deepEqual(await emails({ q: '.*' }), [], 'a search is text, never a pattern');

  assert.deepEqual(await readOrderSource(db, String(chat)), { recorded: true, source: 'chatgpt.com', medium: null, campaign: null, referrerDomain: null });
  assert.equal((await readOrderSource(db, String(plain))).recorded, false);
  await assert.rejects(readOrderSource(db, String(new ObjectId())));
});
