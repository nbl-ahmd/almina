import type { Db } from 'mongodb';
import { readApiEnvironment } from '@almina/config/env';
import { createDatabase } from '../../apps/api/src/database.js';
/**
 * Every branch signs in with its own store login, so the older per-person staff accounts (role "user" that are not
 * branch accounts) are no longer needed. This retires them: the account is disabled, its sessions and push devices are
 * removed, and a marker is written so exactly these accounts can be restored. Nothing is deleted: orders, audit rows and
 * status history keep pointing at the same account ids, and the password hash is kept for rollback.
 * Administrators and branch store logins are never touched. Repeatable: already retired accounts are skipped.
 */
const legacy = { role: 'user', accountType: { $ne: 'branch' }, disabled: { $ne: true } } as const;
export async function planRetireLegacyStaff(db: Db) { return { legacyStaff: await db.collection('users').countDocuments(legacy, { maxTimeMS: 5000 }) }; }
export async function retireLegacyStaff(db: Db) {
  const ids = (await db.collection('users').find(legacy, { projection: { _id: 1 }, maxTimeMS: 5000 }).limit(5000).toArray()).map(row => row._id);
  if (!ids.length) return { retired: 0, sessionsRemoved: 0 };
  const at = new Date();
  const updated = await db.collection('users').updateMany({ _id: { $in: ids }, ...legacy }, { $set: { disabled: true, retiredLegacyStaff: { at } }, $unset: { subscription: '', pushSubscriptions: '' }, $inc: { loginRevision: 1 } });
  const sessions = await db.collection('api_sessions').deleteMany({ userId: { $in: ids } });
  return { retired: updated.modifiedCount, sessionsRemoved: sessions.deletedCount };
}
/** Restores only accounts this script retired. Sessions and push devices are not restored; people sign in and subscribe again. */
export async function restoreLegacyStaff(db: Db) {
  const result = await db.collection('users').updateMany({ role: 'user', accountType: { $ne: 'branch' }, 'retiredLegacyStaff.at': { $exists: true } }, { $unset: { disabled: '', retiredLegacyStaff: '' }, $inc: { loginRevision: 1 } });
  return { restored: result.modifiedCount };
}
async function main() {
  const args = process.argv.slice(2);
  if (!args.length) { process.stdout.write('Retire legacy staff accounts (role "user", not branch logins): disable, remove sessions and push devices, keep every record. Use --plan to count (read-only), --apply to run, --rollback to restore. Never deletes.\n'); return; }
  if (args.length !== 1 || !['--plan', '--apply', '--rollback'].includes(args[0]!)) throw new Error('Invalid arguments');
  const env = readApiEnvironment(process.env);
  if (env.database.mode !== 'enabled') throw new Error('Database disabled');
  const database = createDatabase(env.database);
  try { const db = await database.getDb(); process.stdout.write(JSON.stringify(args[0] === '--plan' ? await planRetireLegacyStaff(db) : args[0] === '--apply' ? await retireLegacyStaff(db) : await restoreLegacyStaff(db)) + '\n'); } finally { await database.close(); }
}
if (process.argv[1]?.endsWith('/retire-legacy-staff.ts')) void main().catch(() => { process.stderr.write('Legacy staff retirement failed; no account details logged.\n'); process.exitCode = 1; });
