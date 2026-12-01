/** Optional starter hierarchy: places existing categories under main categories, adds empty subcategories and the few
 *  sections marked `create` (Sports Nutrition has none in the shop yet).
 *
 *    npm run db:categories:plan                      read-only dry run (default)
 *    npm run db:categories:plan -- --apply           make the changes
 *    npm run db:categories:plan -- --rollback        read-only preview of the reversal
 *    npm run db:categories:plan -- --rollback --apply
 *
 *  It never renames or hides a category, never touches a product, creates only the categories marked `create`, and never
 *  overrides a choice staff already made. Running it again changes nothing. See docs/migration/CATEGORY_HIERARCHY_2026-12-01.md. */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ObjectId, type Db, type Document } from 'mongodb';
import { z } from 'zod';
import { readApiEnvironment } from '@almina/config/env';
import { createDatabase } from '../../apps/api/src/database.js';
import {
  archiveMainCategory, archiveSubcategory, createMainCategory, createSection, createSubcategory, orderTaxonomy, updateSection,
} from '../../apps/api/src/modules/catalog/taxonomy.js';
import { archiveEntity } from '../../apps/api/src/modules/media/retention.js';

const name = z.string().trim().min(1).max(80);
const named = { name, nameAr: z.string().trim().min(1).max(80) };
export const categoryTreeSchema = z.object({
  version: z.string().regex(/^[a-z0-9-]{1,40}$/),
  mainCategories: z.array(z.object({ ...named, sections: z.array(z.object({ ...named,
    /** Add this category if the shop has none by this name. Without it, a missing category is only reported. */
    create: z.boolean().default(false), subcategories: z.array(z.object(named).strict()).default([]) }).strict()) }).strict()),
  /** Categories kept out of the main categories; only a missing Arabic name is added. */
  otherSections: z.array(z.object(named).strict()).default([]),
}).strict();
export type CategoryTreePlan = z.infer<typeof categoryTreeSchema>;
/** Recorded in the audit trail as the author of seeded changes. */
const actor = '000000000000000000000000';
const live = { archivedAt: { $exists: false } };
const same = (value: string) => ({ $regex: `^\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, $options: 'i' });
type Snapshot = Document & { _id: string; mainIds: string[]; subcategoryIds: string[]; sections: { id: string; mainCategory?: string; nameAr?: string }[] };

/** Applies the plan, or with `write: false` only reports what applying it would do. */
export async function applyCategoryTree(db: Db, raw: unknown, write: boolean) {
  const plan = categoryTreeSchema.parse(raw), actions: string[] = [], skipped: string[] = [];
  if (write) {
    // Taken once, before the first change, so a later run or a half-finished one can still be reversed.
    const [mains, subcategories, sections] = await Promise.all([
      db.collection('main_categories').find({}, { projection: { _id: 1 } }).toArray(),
      db.collection('subcategories').find({}, { projection: { _id: 1 } }).toArray(),
      db.collection('categories').find({}, { projection: { mainCategory: 1, nameAr: 1 } }).toArray(),
    ]);
    await db.collection<Snapshot>('category_tree_seeds').updateOne({ _id: plan.version }, { $setOnInsert: {
      mainIds: mains.map(row => String(row._id)), subcategoryIds: subcategories.map(row => String(row._id)),
      sections: sections.map(row => ({ id: String(row._id), ...(row.mainCategory ? { mainCategory: String(row.mainCategory) } : {}), ...(row.nameAr ? { nameAr: String(row.nameAr) } : {}) })),
      createdAt: new Date(),
    } }, { upsert: true });
  }
  const mainOrder: string[] = [];
  const mainsWereOrdered = Boolean(await db.collection('main_categories').findOne({ ...live, position: { $exists: true } }));
  for (const wanted of plan.mainCategories) {
    const matches = await db.collection('categories').find({ ...live, name: { $in: wanted.sections.map(section => new RegExp(same(section.name).$regex, 'i')) } }).limit(500).toArray();
    const found: { wanted: typeof wanted.sections[number]; row: Document }[] = [], missing: typeof wanted.sections = [];
    for (const section of wanted.sections) {
      const candidates = matches.filter(row => String(row.name).trim().toLowerCase() === section.name.toLowerCase());
      if (candidates.length === 1) { found.push({ wanted: section, row: candidates[0]! }); continue; }
      if (!candidates.length && section.create) {
        // A category staff archived stays archived; only one this script itself reversed is added again.
        if (await db.collection('categories').findOne({ name: same(section.name), archivedAt: { $exists: true }, seedReversed: { $ne: true } })) skipped.push(`${wanted.name} › ${section.name}: staff archived this category`);
        else missing.push(section);
        continue;
      }
      skipped.push(`${wanted.name} › ${section.name}: ${candidates.length ? 'more than one category has this name' : 'no category has this name'}`);
    }
    let main = await db.collection('main_categories').findOne({ ...live, name: same(wanted.name) });
    // A main category with nothing to hold would be invisible in the shop.
    if (!main && !found.length && !missing.length) { skipped.push(`${wanted.name}: none of its categories exist`); continue; }
    if (!main) {
      actions.push(`add main category ${wanted.name}`);
      if (write) main = { _id: new ObjectId((await createMainCategory(db, { name: wanted.name, nameAr: wanted.nameAr }, actor))._id) };
    }
    if (main) mainOrder.push(String(main._id));
    const hadSections = main ? Boolean(await db.collection('categories').findOne({ ...live, mainCategory: main._id })) : false;
    const placed: string[] = [];
    for (const section of missing) {
      actions.push(`add category ${section.name} in ${wanted.name}`);
      if (!write || !main) { for (const sub of section.subcategories) actions.push(`add subcategory ${section.name} › ${sub.name}`); continue; }
      const { _id } = await createSection(db, { name: section.name, nameAr: section.nameAr, mainCategory: String(main._id) }, actor);
      found.push({ wanted: section, row: (await db.collection('categories').findOne({ _id: new ObjectId(_id) }))! });
    }
    // The file's order, whether a section was just added or already existed.
    found.sort((left, right) => wanted.sections.indexOf(left.wanted) - wanted.sections.indexOf(right.wanted));
    for (const { wanted: section, row } of found) {
      const change: Record<string, string> = {};
      if (!row.mainCategory) { actions.push(`place ${row.name} in ${wanted.name}`); if (main) change.mainCategory = String(main._id); }
      else if (String(row.mainCategory) !== String(main?._id)) skipped.push(`${wanted.name} › ${row.name}: staff already placed it elsewhere`);
      if (!row.nameAr) { actions.push(`add the Arabic name of ${row.name}`); change.nameAr = section.nameAr; }
      if (write && Object.keys(change).length) await updateSection(db, String(row._id), change, actor);
      if (change.mainCategory || (main && String(row.mainCategory) === String(main._id))) placed.push(String(row._id));
      const existingSubs = await db.collection('subcategories').find({ category: row._id }).toArray();
      const createdSubs: string[] = [];
      for (const sub of section.subcategories) {
        // A name staff archived stays archived; only one this script itself reversed is added again.
        if (existingSubs.some(item => String(item.name).trim().toLowerCase() === sub.name.toLowerCase() && item.seedReversed !== true)) continue;
        actions.push(`add subcategory ${row.name} › ${sub.name}`);
        if (write) createdSubs.push((await createSubcategory(db, { category: String(row._id), name: sub.name, nameAr: sub.nameAr }, actor))._id);
      }
      // Keep the file's order, but only for a group nobody has arranged yet.
      if (write && createdSubs.length && !existingSubs.some(item => !item.archivedAt)) await orderTaxonomy(db, { level: 'subcategory', parent: String(row._id), ids: createdSubs }, actor);
    }
    if (write && main && placed.length && !hadSections) await orderTaxonomy(db, { level: 'section', parent: String(main._id), ids: placed }, actor);
  }
  for (const other of plan.otherSections) {
    const row = await db.collection('categories').findOne({ ...live, name: same(other.name) });
    if (!row || row.nameAr) continue;
    actions.push(`add the Arabic name of ${row.name}`);
    if (write) await updateSection(db, String(row._id), { nameAr: other.nameAr }, actor);
  }
  if (write && !mainsWereOrdered && mainOrder.length) {
    const all = await db.collection('main_categories').find(live, { projection: { _id: 1 } }).toArray();
    if (all.length === mainOrder.length) await orderTaxonomy(db, { level: 'main', ids: mainOrder }, actor);
  }
  return { actions, skipped };
}

/** Reverses what the plan added. Anything staff have since used (a subcategory holding products, a main category holding
 *  other sections) is kept and reported. */
export async function rollbackCategoryTree(db: Db, raw: unknown, write: boolean) {
  const plan = categoryTreeSchema.parse(raw), actions: string[] = [], skipped: string[] = [];
  const snapshot = await db.collection<Snapshot>('category_tree_seeds').findOne({ _id: plan.version });
  if (!snapshot) return { actions, skipped: ['The plan has not been applied to this database.'] };
  for (const wanted of plan.mainCategories) {
    const main = await db.collection('main_categories').findOne({ ...live, name: same(wanted.name) });
    const seededMain = main && !snapshot.mainIds.includes(String(main._id));
    const leaving: string[] = [];
    for (const section of wanted.sections) {
      const row = await db.collection('categories').findOne({ ...live, name: same(section.name) });
      if (!row) continue;
      const before = snapshot.sections.find(item => item.id === String(row._id));
      // A category that did not exist before is reversed only if the plan was allowed to create it.
      if (!before && !section.create) continue;
      let kept = false;
      for (const sub of section.subcategories) {
        const found = await db.collection('subcategories').findOne({ ...live, category: row._id, name: same(sub.name) });
        if (!found || snapshot.subcategoryIds.includes(String(found._id))) continue;
        if (await db.collection('products').findOne({ ...live, subcategory: found._id })) { skipped.push(`keep ${row.name} › ${found.name}: products are placed in it`); kept = true; continue; }
        actions.push(`archive subcategory ${row.name} › ${found.name}`);
        if (write) { await archiveSubcategory(db, String(found._id), actor); await db.collection('subcategories').updateOne({ _id: found._id }, { $set: { seedReversed: true } }); }
      }
      if (!before) {
        const products = await db.collection('products').findOne({ ...live, category: row._id });
        const others = await db.collection('subcategories').countDocuments({ ...live, category: row._id });
        // In a preview the subcategories above are still there, so only staff additions beyond them count.
        const planned = write ? 0 : await db.collection('subcategories').countDocuments({ ...live, category: row._id, name: { $in: section.subcategories.map(item => new RegExp(same(item.name).$regex, 'i')) } });
        if (products || kept || others > planned) { skipped.push(`keep category ${row.name}: it holds products or subcategories`); continue; }
        actions.push(`archive category ${row.name}`); leaving.push(String(row._id));
        if (write) { await archiveEntity(db, 'categories', String(row._id), actor); await db.collection('categories').updateOne({ _id: row._id }, { $set: { seedReversed: true } }); }
        continue;
      }
      const change: Record<string, string> = {};
      if (!before.mainCategory && main && String(row.mainCategory) === String(main._id)) { actions.push(`take ${row.name} out of ${wanted.name}`); change.mainCategory = ''; leaving.push(String(row._id)); }
      if (!before.nameAr && row.nameAr === section.nameAr) { actions.push(`remove the seeded Arabic name of ${row.name}`); change.nameAr = ''; }
      if (write && Object.keys(change).length) {
        await updateSection(db, String(row._id), change, actor);
        if (change.mainCategory === '') await db.collection('categories').updateOne({ _id: row._id }, { $unset: { position: '' } });
      }
    }
    if (!main || !seededMain) continue;
    const others = await db.collection('categories').find({ ...live, mainCategory: main._id }, { projection: { _id: 1 } }).toArray();
    if (others.some(row => write || !leaving.includes(String(row._id)))) { skipped.push(`keep main category ${wanted.name}: it still holds sections`); continue; }
    actions.push(`archive main category ${wanted.name}`);
    if (write) await archiveMainCategory(db, String(main._id), actor);
  }
  for (const other of plan.otherSections) {
    const row = await db.collection('categories').findOne({ ...live, name: same(other.name) });
    const before = row && snapshot.sections.find(item => item.id === String(row._id));
    if (!row || !before || before.nameAr || row.nameAr !== other.nameAr) continue;
    actions.push(`remove the seeded Arabic name of ${row.name}`);
    if (write) await updateSection(db, String(row._id), { nameAr: '' }, actor);
  }
  // While something is kept, so is the record of what came before, so the reversal can be finished later.
  if (write && !skipped.length) await db.collection<Snapshot>('category_tree_seeds').deleteOne({ _id: plan.version });
  return { actions, skipped };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if ([...args].some(arg => arg !== '--apply' && arg !== '--rollback')) throw new Error('Invalid arguments');
  const plan: unknown = JSON.parse(await readFile(new URL('./category-tree.json', import.meta.url), 'utf8'));
  categoryTreeSchema.parse(plan);
  const env = readApiEnvironment(process.env);
  if (env.database.mode !== 'enabled') throw new Error('Database disabled');
  const database = createDatabase(env.database), write = args.has('--apply'), rollback = args.has('--rollback');
  try {
    const result = await (rollback ? rollbackCategoryTree : applyCategoryTree)(await database.getDb(), plan, write);
    process.stdout.write(`${JSON.stringify({ event: 'category_tree', mode: rollback ? 'rollback' : 'apply', dryRun: !write, ...result }, null, 2)}\n`);
  } finally { await database.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main().catch(() => {
  // Native database errors can include documents, addresses and other sensitive values.
  process.stderr.write('{"event":"category_tree_failed"}\n');
  process.exitCode = 1;
});
