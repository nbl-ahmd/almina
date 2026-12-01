/** Optional starter hierarchy from the command line. The admin console offers the same tree (Categories → Add starter
 *  categories), which needs no database credentials; this script remains for dry runs and for reversing it.
 *
 *    npm run db:categories:plan                      read-only dry run (default)
 *    npm run db:categories:plan -- --apply           make the changes
 *    npm run db:categories:plan -- --rollback        read-only preview of the reversal
 *    npm run db:categories:plan -- --rollback --apply
 *
 *  The tree is in apps/api/src/modules/catalog/starter-tree-plan.ts and the rules in starter-tree.ts beside it.
 *  Running it again changes nothing. See docs/migration/CATEGORY_HIERARCHY_2026-12-01.md. */
import { pathToFileURL } from 'node:url';
import { readApiEnvironment } from '@almina/config/env';
import { createDatabase } from '../../apps/api/src/database.js';
import { applyCategoryTree, rollbackCategoryTree } from '../../apps/api/src/modules/catalog/starter-tree.js';
import { starterTree } from '../../apps/api/src/modules/catalog/starter-tree-plan.js';

async function main() {
  const args = new Set(process.argv.slice(2));
  if ([...args].some(arg => arg !== '--apply' && arg !== '--rollback')) throw new Error('Invalid arguments');
  const env = readApiEnvironment(process.env);
  if (env.database.mode !== 'enabled') throw new Error('Database disabled');
  const database = createDatabase(env.database), write = args.has('--apply'), rollback = args.has('--rollback');
  try {
    const result = await (rollback ? rollbackCategoryTree : applyCategoryTree)(await database.getDb(), starterTree, write);
    process.stdout.write(`${JSON.stringify({ event: 'category_tree', mode: rollback ? 'rollback' : 'apply', dryRun: !write, ...result }, null, 2)}\n`);
  } finally { await database.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main().catch(() => {
  // Native database errors can include documents, addresses and other sensitive values.
  process.stderr.write('{"event":"category_tree_failed"}\n');
  process.exitCode = 1;
});
