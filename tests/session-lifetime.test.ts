import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { hash } from 'bcryptjs';
import { createSessionService } from '../apps/api/src/modules/auth/sessions';
import { sessionPolicy, cookieOptions } from '../apps/api/src/modules/auth/cookies';

const hour = 3600000, digest = (value: string) => createHash('sha256').update(value).digest('hex');
function fixture(accountType?: 'branch') {
  const userId = new ObjectId(), password = '$2b$12$' + 'a'.repeat(53), sessions = new Map<string, Record<string, unknown>>(), updates: Record<string, unknown>[] = [];
  const user = { _id: userId, username: 'staff', name: 'Staff', role: accountType ? 'user' : 'admin', cities: [], password, ...(accountType ? { accountType, branchId: '11111111-1111-4111-8111-111111111111' } : {}) };
  const db = { collection: (name: string) => ({
    findOne: async (filter: Record<string, unknown>) => name === 'api_sessions' ? (() => { const row = sessions.get(String(filter.tokenHash)); return row && (row.expiresAt as Date).getTime() > Date.now() ? row : null; })() : user,
    insertOne: async (row: Record<string, unknown>) => { sessions.set(String(row.tokenHash), row); },
    updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => { updates.push(update.$set); Object.assign(sessions.get(String(filter.tokenHash))!, update.$set); },
  }) };
  const add = (token: string, row: Record<string, unknown>) => sessions.set(digest(token), { userId, passwordFingerprint: digest(password), scheme: 'cookie-v2', ...row });
  return { service: createSessionService(async () => db as never), add, sessions, updates };
}

test('store logins last longer than administrator logins', () => {
  assert.deepEqual(sessionPolicy({ accountType: 'branch' }), { idleMs: 12 * hour, absoluteMs: 7 * 24 * hour });
  assert.deepEqual(sessionPolicy({}), { idleMs: 8 * hour, absoluteMs: 24 * hour });
  assert.equal(cookieOptions(false).maxAge, 24 * hour); assert.equal(cookieOptions(false, 7 * 24 * hour).maxAge, 7 * 24 * hour);
});
test('a session in use is renewed, once in a while, and never past its cap', async () => {
  const { add, service, updates, sessions } = fixture(), token = 'A'.repeat(43), now = Date.now();
  add(token, { expiresAt: new Date(now + 2 * hour), absoluteExpiresAt: new Date(now + 5 * hour) });
  await service.authenticate(token);
  assert.equal(updates.length, 1);
  assert.ok((updates[0]!.expiresAt as Date).getTime() <= now + 5 * hour + 50, 'idle renewal stops at the cap');
  assert.ok((updates[0]!.expiresAt as Date).getTime() >= now + 5 * hour - 50);
  await service.authenticate(token); assert.equal(updates.length, 1, 'no further write once it already reaches the cap');
  const fresh = 'B'.repeat(43); add(fresh, { expiresAt: new Date(now + 8 * hour - 60000), absoluteExpiresAt: new Date(now + 24 * hour) });
  await service.authenticate(fresh); assert.equal(updates.length, 1, 'a session renewed in the last ten minutes is not written again');
  assert.ok(sessions.size === 2);
});
test('idle and absolute ends are enforced; older sessions keep their original end and do not slide', async () => {
  const { add, service, updates } = fixture(), now = Date.now();
  add('C'.repeat(43), { expiresAt: new Date(now - 1000), absoluteExpiresAt: new Date(now + hour) });
  await assert.rejects(service.authenticate('C'.repeat(43)), { status: 401 });
  add('D'.repeat(43), { expiresAt: new Date(now + hour), absoluteExpiresAt: new Date(now - 1000) });
  await assert.rejects(service.authenticate('D'.repeat(43)), { status: 401 });
  add('E'.repeat(43), { expiresAt: new Date(now + hour) });
  assert.equal((await service.authenticate('E'.repeat(43))).username, 'staff'); assert.equal(updates.length, 0);
});
test('signing in sets the idle end and the cap for the kind of account', async () => {
  for (const [kind, policy] of [[undefined, sessionPolicy({})], ['branch' as const, sessionPolicy({ accountType: 'branch' })]] as const) {
    const { sessions } = fixture(kind);
    const real = await hash('correct horse battery staple', 4);
    // Replace the stored hash so the real login path runs end to end.
    const db = { collection: (name: string) => ({ findOne: async () => name === 'users' ? { _id: new ObjectId(), username: 'staff', name: 'Staff', role: kind ? 'user' : 'admin', cities: [], password: real.replace('$2a$', '$2b$'), ...(kind ? { accountType: kind, branchId: '11111111-1111-4111-8111-111111111111' } : {}) } : null,
      insertOne: async (doc: Record<string, unknown>) => { sessions.set(String(doc.tokenHash), doc); } }) };
    const before = Date.now(), login = await createSessionService(async () => db as never).login({ username: 'staff', password: 'correct horse battery staple' });
    const stored = [...sessions.values()][0]!;
    assert.equal(login.lifetimeMs, policy.absoluteMs);
    assert.ok(Math.abs((stored.absoluteExpiresAt as Date).getTime() - (before + policy.absoluteMs)) < 2000);
    assert.ok(Math.abs((stored.expiresAt as Date).getTime() - (before + policy.idleMs)) < 2000);
  }
});
