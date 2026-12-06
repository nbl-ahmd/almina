import type { Db } from 'mongodb';
import { readApiEnvironment } from '@almina/config/env';
import { createDatabase } from '../../apps/api/src/database.js';
/**
 * Additive and repeatable. Only orders that already have a polygon (zone) assignment and no stamped decision get one,
 * copying the existing owner, so the invariant `branchRouting.branchId === deliveryAssignment.branchId` holds for old orders too.
 * Orders without a polygon assignment are deliberately left alone: they keep the legacy read-time rules and no order changes owner.
 */
export async function backfillBranchRouting(db: Db) {
  let scanned = 0, changed = 0;
  const cursor = db.collection('orders').find({ branchRouting: { $exists: false }, 'deliveryAssignment.branchId': { $type: 'string' } }, { projection: { 'deliveryAssignment.branchId': 1, 'deliveryAssignment.zoneName': 1, 'routing.areaId': 1 }, batchSize: 100, maxTimeMS: 60000 });
  for await (const order of cursor) {
    scanned++;
    const result = await db.collection('orders').updateOne({ _id: order._id, branchRouting: { $exists: false } }, { $set: { branchRouting: {
      version: 1, branchId: order.deliveryAssignment.branchId, rule: 'zone', reason: `Inside delivery zone ${String(order.deliveryAssignment.zoneName ?? '').slice(0, 100)}. Recorded retroactively.`.replace(' .', '.'),
      mode: 'legacy', policyRevision: 0, areaId: typeof order.routing?.areaId === 'string' ? order.routing.areaId : null, trace: ['backfill'], revision: 0, decidedAt: new Date(), backfilledAt: new Date() } } }, { maxTimeMS: 5000 });
    changed += result.modifiedCount;
  }
  return { scanned, changed };
}
/** Rollback: removes only what this script wrote. Stamps made at checkout or by administrators have no `backfilledAt` and are never touched. */
export async function rollbackBranchRouting(db: Db) {
  const result = await db.collection('orders').updateMany({ 'branchRouting.backfilledAt': { $exists: true }, 'branchRouting.rule': 'zone', 'branchRouting.revision': 0 }, { $unset: { branchRouting: '' } }, { maxTimeMS: 60000 });
  return { removed: result.modifiedCount };
}
async function main() {
  const args = process.argv.slice(2);
  if (!args.length) { process.stdout.write('Plan (no database is contacted): stamp branchRouting {rule:"zone"} on orders that have a polygon assignment and no stamp. Idempotent; use --apply to run and --rollback to remove only what this script wrote.\n'); return; }
  if (args.length !== 1 || !['--apply', '--rollback'].includes(args[0]!)) throw new Error('Invalid arguments');
  const env = readApiEnvironment(process.env);
  if (env.database.mode !== 'enabled') throw new Error('Database disabled');
  const database = createDatabase(env.database);
  try { const db = await database.getDb(); process.stdout.write(JSON.stringify(args[0] === '--apply' ? await backfillBranchRouting(db) : await rollbackBranchRouting(db)) + '\n'); } finally { await database.close(); }
}
if (process.argv[1]?.endsWith('/branch-routing.ts')) void main().catch(() => { process.stderr.write('Branch routing migration failed; no customer details logged.\n'); process.exitCode = 1; });
