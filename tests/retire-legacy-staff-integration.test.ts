import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { planRetireLegacyStaff, retireLegacyStaff, restoreLegacyStaff } from '../scripts/migrations/retire-legacy-staff';
const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database required');
test('retiring legacy staff disables only non-branch staff, removes their sessions, is repeatable and reversible', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_retire_' + randomUUID().replaceAll('-', ''));
  try {
    const admin = new ObjectId(), branch = new ObjectId(), staff1 = new ObjectId(), staff2 = new ObjectId(), already = new ObjectId();
    await db.collection('users').insertMany([
      { _id: admin, username: 'owner', role: 'admin' },
      { _id: branch, username: 'store', role: 'user', accountType: 'branch', branchId: randomUUID() },
      { _id: staff1, username: 'old-one', role: 'user', cities: ['A'], subscription: { endpoint: 'x' }, pushSubscriptions: [{ endpoint: 'x' }] },
      { _id: staff2, username: 'old-two', role: 'user', cities: ['B'] },
      { _id: already, username: 'old-off', role: 'user', disabled: true },
    ]);
    await db.collection('api_sessions').insertMany([staff1, staff2, branch, admin].map(userId => ({ userId, expiresAt: new Date(Date.now() + 1e6) })));
    assert.deepEqual(await planRetireLegacyStaff(db), { legacyStaff: 2 });
    assert.deepEqual(await retireLegacyStaff(db), { retired: 2, sessionsRemoved: 2 });
    assert.deepEqual(await retireLegacyStaff(db), { retired: 0, sessionsRemoved: 0 }, 'repeating changes nothing');
    const rows = new Map((await db.collection('users').find().toArray()).map(row => [row.username, row]));
    assert.equal(rows.get('old-one')!.disabled, true);
    assert.equal(rows.get('old-one')!.subscription, undefined);
    assert.equal(rows.get('owner')!.disabled, undefined, 'administrators are never touched');
    assert.equal(rows.get('store')!.disabled, undefined, 'branch store logins are never touched');
    assert.equal(await db.collection('api_sessions').countDocuments(), 2, 'branch and administrator sessions survive');
    assert.deepEqual(await restoreLegacyStaff(db), { restored: 2 });
    const back = new Map((await db.collection('users').find().toArray()).map(row => [row.username, row]));
    assert.equal(back.get('old-one')!.disabled, undefined);
    assert.equal(back.get('old-off')!.disabled, true, 'accounts that were already off stay off');
  } finally { await db.dropDatabase(); await client.close(); }
});
