import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { readStaffActivity } from '../apps/api/src/modules/audit/activity';

const uri = process.env.COMMERCE_TEST_URI;
assert.ok(uri || process.env.REQUIRE_DATABASE_TESTS !== '1', 'Disposable database is required');

test('the activity page reads from a real database, with and without rows', { skip: !uri }, async () => {
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_activity_test_' + randomUUID().replaceAll('-', ''));
  try {
    assert.deepEqual(await readStaffActivity(db, { days: '7', limit: '50' }), { items: [], people: [], next: null, days: 7 });
    const actor = new ObjectId(), at = new Date();
    await db.collection('staff_activity').insertMany([
      { at, actorId: actor, actorName: 'Shafi', actorUsername: 'shafi', actorRole: 'admin', storeAccount: false, method: 'POST', route: '/auth/login', area: 'accounts', action: 'Signed in',
        targetId: null, status: 200, outcome: 'done', fields: [], changes: [], requestId: null, expiresAt: new Date(at.getTime() + 1e9) },
      { at, actorId: actor, actorName: 'Shafi', actorUsername: 'shafi', actorRole: 'admin', storeAccount: false, method: 'PUT', route: '/products/:id', area: 'products', action: 'Edited a product',
        targetId: 'd'.repeat(24), status: 200, outcome: 'done', fields: ['price'], changes: [{ field: 'price', from: 25, to: 30 }], requestId: 'abc', expiresAt: new Date(at.getTime() + 1e9) },
    ]);
    const page = await readStaffActivity(db, { days: '7', limit: '50' });
    assert.equal(page.items.length, 2); assert.equal(page.people[0]?.count, 1);
  } finally { await db.dropDatabase(); await client.close(); }
});
