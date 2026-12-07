import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId, type Document } from 'mongodb';
import { readReviewRequestSettings, saveReviewRequestSettings, stopReviewRequests, reviewRequestWorker, type ReviewDelivery } from '../apps/api/src/modules/growth/review-requests';
import { EmailBudgetExceeded, emailHash } from '../apps/api/src/modules/notifications/provider';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');

const HOUR = 3600000;
const northLink = 'https://g.page/r/synthetic-north/review', southFallback = 'https://search.google.com/local/writereview?placeid=synthetic-fallback';

test('Google review requests: per-branch links, one send per order, and every reason not to ask', { skip: !uri }, async t => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('reviews_' + randomUUID().replaceAll('-', ''));
  const northId = randomUUID(), southId = randomUUID(), admin = new ObjectId(), northStaff = new ObjectId(), southStaff = new ObjectId();
  const T0 = new Date('2026-12-10T08:00:00Z');
  let clock = T0;
  const sent: ReviewDelivery[] = [];
  let failNext: Error | null = null;
  const worker = reviewRequestWorker(async () => db, { origin: 'https://shop.example/', enabled: () => true, now: () => clock,
    send: async message => { if (failNext) { const error = failNext; failNext = null; throw error; } sent.push(message); } });
  await worker.stop(); // Only the explicit runs below drive it.
  const drain = async (at: Date) => { clock = at; for (let i = 0; i < 30 && await worker.run(); i++) { /* drain */ } };
  const order = (fields: Document = {}): Document => ({ _id: new ObjectId(), schemaVersion: 2, orderId: 'OD' + Math.floor(Math.random() * 1e9), status: 'dispatched',
    customer: { name: 'Synthetic Shopper', email: 'shopper@example.invalid', payment: 'cash' }, payment: { provider: 'cash' }, ...fields });
  // Order ids carry their creation time; discovery reads only recently placed orders, so ids must match the synthetic clock.
  const idAt = (at: Date) => new ObjectId(Math.floor(at.getTime() / 1000 - 3600).toString(16).padStart(8, '0') + randomUUID().replaceAll('-', '').slice(0, 16));
  const dispatched = (at: Date, actorId: ObjectId = northStaff) => ({ _id: idAt(at), statusHistory: [{ status: 'confirmed', at: new Date(at.getTime() - HOUR), actorId }, { status: 'dispatched', at, actorId }] });
  const row = (id: unknown) => db.collection('review_requests').findOne({ _id: id as ObjectId });
  try {
    await db.collection<Document & { _id: string }>('growth_settings').insertMany([
      { _id: 'order-routing', revision: 0, active: false, fallbackBranchId: null, branches: [{ id: northId, name: 'Synthetic North', enabled: true, areaIds: [] }, { id: southId, name: 'Synthetic South', enabled: true, areaIds: [] }] },
      { _id: 'pharmacy', googleReviewUrl: southFallback, revision: 1 }]);
    await db.collection('users').insertMany([{ _id: admin, role: 'admin' }, { _id: northStaff, role: 'user', branchId: northId }, { _id: southStaff, role: 'user', branchId: southId }]);

    await t.test('settings: admin links are validated, revisioned, and the start time is stamped only when switched on', async () => {
      const initial = await readReviewRequestSettings(db);
      assert.deepEqual({ ...initial, emailReady: false }, { revision: 0, enabled: false, branches: [], enabledAt: null, fallbackUrl: southFallback, emailReady: false });
      await assert.rejects(saveReviewRequestSettings(db, { revision: 0, enabled: false, branches: [{ branchId: northId, url: 'https://www.google.com/maps?cid=123' }] }, String(admin)), { code: 'INVALID_REQUEST' });
      await assert.rejects(saveReviewRequestSettings(db, { revision: 0, enabled: false, branches: [{ branchId: randomUUID(), url: northLink }] }, String(admin)), { code: 'INVALID_REQUEST' });
      await assert.rejects(saveReviewRequestSettings(db, { revision: 0, enabled: true, enabledAt: new Date().toISOString(), branches: [] }, String(admin)), { code: 'INVALID_REQUEST' });
      const off = await saveReviewRequestSettings(db, { revision: 0, enabled: false, branches: [{ branchId: northId, url: northLink, googleName: 'Synthetic Care Pharmacy' }] }, String(admin), new Date(T0.getTime() - 5 * HOUR));
      assert.equal(off.enabledAt, null);
      const on = await saveReviewRequestSettings(db, { revision: 1, enabled: true, branches: off.branches }, String(admin), T0);
      assert.equal(on.enabledAt, T0.toISOString());
      const again = await saveReviewRequestSettings(db, { revision: 2, enabled: true, branches: on.branches }, String(admin), new Date(T0.getTime() + HOUR));
      assert.equal(again.enabledAt, T0.toISOString(), 'saving while on keeps the original start');
      await assert.rejects(saveReviewRequestSettings(db, { revision: 1, enabled: false, branches: [] }, String(admin)), { code: 'IDEMPOTENCY_CONFLICT' });
    });

    const a = order({ ...dispatched(new Date(T0.getTime() + HOUR)), customer: { name: 'Sara <b>Ali</b>', email: ' Sara@Example.invalid ', payment: 'cash' } });
    const before = order({ ...dispatched(new Date(T0.getTime() - HOUR)), customer: { name: 'Early', email: 'early@example.invalid' } });
    const wholesale = order({ ...dispatched(new Date(T0.getTime() + HOUR)), channel: 'wholesale', customer: { name: 'Trade', email: 'trade@example.invalid' } });
    const testCard = order({ ...dispatched(new Date(T0.getTime() + HOUR)), payment: { provider: 'stripe', testMode: true, state: 'paid' }, customer: { name: 'Card', email: 'card@example.invalid' } });
    const south = order({ ...dispatched(new Date(T0.getTime() + HOUR), southStaff), customer: { name: 'South', email: 'south@example.invalid' } });
    const later = order({ ...dispatched(new Date(T0.getTime() + 2 * HOUR)), customer: { name: 'Sara', email: 'sara@example.invalid' } });
    const cancelled = order({ ...dispatched(new Date(T0.getTime() + HOUR)), customer: { name: 'Cancel', email: 'cancel@example.invalid' } });
    const suppressed = order({ ...dispatched(new Date(T0.getTime() + HOUR)), customer: { name: 'Bounce', email: 'bounce@example.invalid' } });

    await t.test('queues only retail orders dispatched after switch-on, and waits a day', async () => {
      await db.collection('orders').insertMany([a, before, wholesale, testCard, south, later, cancelled, suppressed]);
      await db.collection<Document & { _id: string }>('email_suppressions').insertOne({ _id: emailHash('bounce@example.invalid'), hardBounce: true });
      await drain(new Date(T0.getTime() + 3 * HOUR));
      assert.equal(sent.length, 0, 'nothing is sent before a day has passed');
      assert.equal(await row(before._id), null); assert.equal(await row(wholesale._id), null);
      assert.equal((await row(a._id))!.state, 'waiting');
      assert.equal((await row(a._id))!.dueAt.toISOString(), new Date(T0.getTime() + 25 * HOUR).toISOString());
    });

    await t.test('sends once per order, to the dispatching branch, and skips each ineligible case', async () => {
      await db.collection('orders').updateOne({ _id: cancelled._id }, { $set: { status: 'cancelled' } });
      await drain(new Date(T0.getTime() + 27 * HOUR));
      const recipients = sent.map(message => message.to).sort();
      assert.deepEqual(recipients, ['sara@example.invalid', 'south@example.invalid']);
      const toSara = sent.find(message => message.to === 'sara@example.invalid')!;
      assert.equal(toSara.eventId, `review-request:${String(a._id)}`);
      assert.ok(toSara.content.html.includes(northLink) && toSara.content.text.includes(northLink));
      assert.ok(toSara.content.text.includes('Synthetic North branch, which Google lists as Synthetic Care Pharmacy'));
      assert.ok(!toSara.content.html.includes('<b>Ali'), 'customer text is escaped');
      assert.match(toSara.stopUrl, /^https:\/\/shop\.example\/unsubscribe\?for=reviews&token=[A-Za-z0-9_-]{43}$/);
      assert.ok(sent.find(message => message.to === 'south@example.invalid')!.content.html.includes(southFallback.replaceAll('&', '&amp;')), 'a branch with no link uses the pharmacy link');
      assert.equal((await row(a._id))!.state, 'sent');
      assert.deepEqual([(await row(later._id))!.state, (await row(later._id))!.reason], ['skipped', 'recently-asked']);
      assert.deepEqual([(await row(testCard._id))!.state, (await row(testCard._id))!.reason], ['skipped', 'not-eligible']);
      assert.deepEqual([(await row(cancelled._id))!.state, (await row(cancelled._id))!.reason], ['skipped', 'not-eligible']);
      assert.deepEqual([(await row(suppressed._id))!.state, (await row(suppressed._id))!.reason], ['skipped', 'suppressed']);
      await drain(new Date(T0.getTime() + 30 * HOUR));
      assert.equal(sent.length, 2, 'a sent request is never sent again');
    });

    await t.test('the stop link opts the address out of all future review requests', async () => {
      const token = new URL(sent.find(message => message.to === 'sara@example.invalid')!.stopUrl).searchParams.get('token')!;
      assert.equal(await stopReviewRequests(db, token), true);
      assert.equal(await stopReviewRequests(db, 'x'.repeat(43)), false, 'an unknown token changes nothing');
      await assert.rejects(stopReviewRequests(db, 'short'), { code: 'INVALID_REQUEST' });
      const much = new Date(T0.getTime() + 100 * 24 * HOUR);
      const next = order({ ...dispatched(much), customer: { name: 'Sara', email: 'sara@example.invalid' } });
      await db.collection('orders').insertOne(next);
      await drain(new Date(much.getTime() + 25 * HOUR));
      assert.deepEqual([(await row(next._id))!.state, (await row(next._id))!.reason], ['skipped', 'opted-out']);
    });

    await t.test('an unknown outcome is never resent; a full email budget waits; old requests expire', async () => {
      const base = new Date(T0.getTime() + 200 * 24 * HOUR);
      const uncertain = order({ ...dispatched(base), customer: { name: 'U', email: 'uncertain@example.invalid' } });
      await db.collection('orders').insertOne(uncertain);
      await drain(new Date(base.getTime() + HOUR));
      failNext = new Error('provider timeout');
      await drain(new Date(base.getTime() + 25 * HOUR));
      assert.equal((await row(uncertain._id))!.state, 'uncertain');
      const count = sent.length;
      await drain(new Date(base.getTime() + 26 * HOUR));
      assert.equal(sent.length, count, 'uncertain is not retried');

      const budget = order({ ...dispatched(base), customer: { name: 'B', email: 'budget@example.invalid' } });
      await db.collection('orders').insertOne(budget);
      await drain(new Date(base.getTime() + 2 * HOUR));
      failNext = new EmailBudgetExceeded();
      clock = new Date(base.getTime() + 25 * HOUR); await worker.run();
      const waiting = (await row(budget._id))!;
      assert.equal(waiting.state, 'waiting'); assert.equal(waiting.dueAt.toISOString(), new Date(base.getTime() + 26 * HOUR).toISOString());
      assert.equal(waiting.unsubscribeHash, undefined);
      await drain(new Date(base.getTime() + 26 * HOUR));
      assert.equal((await row(budget._id))!.state, 'sent');

      const stale = order({ ...dispatched(base), customer: { name: 'S', email: 'stale@example.invalid' } });
      await db.collection('orders').insertOne(stale);
      await drain(new Date(base.getTime() + 3 * HOUR));
      await drain(new Date(base.getTime() + 80 * HOUR));
      assert.equal((await row(stale._id))!.state, 'expired');
    });

    await t.test('switched off: nothing is queued or sent', async () => {
      const current = await readReviewRequestSettings(db);
      await saveReviewRequestSettings(db, { revision: current.revision, enabled: false, branches: current.branches }, String(admin));
      const base = new Date(T0.getTime() + 300 * 24 * HOUR);
      const off = order({ ...dispatched(base), customer: { name: 'Off', email: 'off@example.invalid' } });
      await db.collection('orders').insertOne(off);
      const count = sent.length;
      await drain(new Date(base.getTime() + 26 * HOUR));
      assert.equal(sent.length, count); assert.equal(await row(off._id), null);
    });
  } finally {
    await db.dropDatabase(); await client.close();
  }
});
