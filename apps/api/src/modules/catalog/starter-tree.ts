import { starterRunSchema, type StarterCounts, type StarterPreview, type StarterStep } from '@almina/contracts';
import { ObjectId, type Db, type Document } from 'mongodb';
import { z } from 'zod';
import { HttpError } from '../../errors.js';
import { archiveEntity } from '../media/retention.js';
import { starterTree } from './starter-tree-plan.js';
import {
  archiveMainCategory, archiveSubcategory, createMainCategory, createSection, createSubcategory, orderTaxonomy, starterOffered,
  starterSeeds, updateSection,
} from './taxonomy.js';

/** Adds the suggested hierarchy: places existing categories under main categories, adds empty subcategories and the few
 *  sections marked `create`. It never renames or hides a category, never touches a product and never overrides a choice
 *  staff already made. Every change goes through the ordinary audited hierarchy functions. */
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
type PlannedMain = CategoryTreePlan['mainCategories'][number];
/** The author recorded in the audit trail when the command-line script makes the changes. */
const scriptActor = '000000000000000000000000';
const live = { archivedAt: { $exists: false } };
const same = (value: string) => ({ $regex: `^\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, $options: 'i' });
type Seed = Document & { _id: string; mainIds: string[]; subcategoryIds: string[]; sections: { id: string; mainCategory?: string; nameAr?: string }[];
  /** Main categories the admin console has finished, and when the whole tree was. */
  steps?: string[]; completedAt?: Date };
type Report = { actions: string[]; skipped: string[]; counts: StarterCounts };
const newReport = (): Report => ({ actions: [], skipped: [], counts: { mainCategories: 0, placed: 0, created: 0, subcategories: 0 } });
function planned(report: Report, kind: keyof StarterCounts, action: string) { report.actions.push(action); report.counts[kind]++; }

/** What the shop looked like before the first change, so a later run or a half-finished one can still be reversed. */
async function takeSnapshot(db: Db, version: string) {
  const [mains, subcategories, sections] = await Promise.all([
    db.collection('main_categories').find({}, { projection: { _id: 1 } }).toArray(),
    db.collection('subcategories').find({}, { projection: { _id: 1 } }).toArray(),
    db.collection('categories').find({}, { projection: { mainCategory: 1, nameAr: 1 } }).toArray(),
  ]);
  await db.collection<Seed>(starterSeeds).updateOne({ _id: version }, { $setOnInsert: {
    mainIds: mains.map(row => String(row._id)), subcategoryIds: subcategories.map(row => String(row._id)),
    sections: sections.map(row => ({ id: String(row._id), ...(row.mainCategory ? { mainCategory: String(row.mainCategory) } : {}), ...(row.nameAr ? { nameAr: String(row.nameAr) } : {}) })),
    createdAt: new Date(),
  } }, { upsert: true });
}

/** One main category with its sections and subcategories, or with `write: false` only what adding it would do. */
async function applyMain(db: Db, wanted: PlannedMain, actor: string, write: boolean, report: Report) {
  const matches = await db.collection('categories').find({ ...live, name: { $in: wanted.sections.map(section => new RegExp(same(section.name).$regex, 'i')) } }).limit(500).toArray();
  const found: { wanted: PlannedMain['sections'][number]; row: Document }[] = [], missing: PlannedMain['sections'] = [];
  for (const section of wanted.sections) {
    const candidates = matches.filter(row => String(row.name).trim().toLowerCase() === section.name.toLowerCase());
    if (candidates.length === 1) { found.push({ wanted: section, row: candidates[0]! }); continue; }
    if (!candidates.length && section.create) {
      // A category staff archived stays archived; only one this tree itself reversed is added again.
      if (await db.collection('categories').findOne({ name: same(section.name), archivedAt: { $exists: true }, seedReversed: { $ne: true } })) report.skipped.push(`${wanted.name} › ${section.name}: staff archived this category`);
      else missing.push(section);
      continue;
    }
    report.skipped.push(`${wanted.name} › ${section.name}: ${candidates.length ? 'more than one category has this name' : 'no category has this name'}`);
  }
  let main = await db.collection('main_categories').findOne({ ...live, name: same(wanted.name) });
  // A main category with nothing to hold would be invisible in the shop.
  if (!main && !found.length && !missing.length) { report.skipped.push(`${wanted.name}: none of its categories exist`); return; }
  if (!main && (missing.length || found.some(item => !item.row.mainCategory))) {
    planned(report, 'mainCategories', `add main category ${wanted.name}`);
    if (write) main = { _id: new ObjectId((await createMainCategory(db, { name: wanted.name, nameAr: wanted.nameAr }, actor))._id) };
  }
  const hadSections = main ? Boolean(await db.collection('categories').findOne({ ...live, mainCategory: main._id })) : false;
  const placed: string[] = [];
  for (const section of missing) {
    planned(report, 'created', `add category ${section.name} in ${wanted.name}`);
    if (!write || !main) { for (const sub of section.subcategories) planned(report, 'subcategories', `add subcategory ${section.name} › ${sub.name}`); continue; }
    const { _id } = await createSection(db, { name: section.name, nameAr: section.nameAr, mainCategory: String(main._id) }, actor);
    found.push({ wanted: section, row: (await db.collection('categories').findOne({ _id: new ObjectId(_id) }))! });
  }
  // The file's order, whether a section was just added or already existed.
  found.sort((left, right) => wanted.sections.indexOf(left.wanted) - wanted.sections.indexOf(right.wanted));
  for (const { wanted: section, row } of found) {
    const change: Record<string, string> = {};
    if (!row.mainCategory) { planned(report, 'placed', `place ${row.name} in ${wanted.name}`); if (main) change.mainCategory = String(main._id); }
    else if (String(row.mainCategory) !== String(main?._id)) report.skipped.push(`${wanted.name} › ${row.name}: staff already placed it elsewhere`);
    if (!row.nameAr) { report.actions.push(`add the Arabic name of ${row.name}`); change.nameAr = section.nameAr; }
    if (write && Object.keys(change).length) await updateSection(db, String(row._id), change, actor);
    if (change.mainCategory || (main && String(row.mainCategory) === String(main._id))) placed.push(String(row._id));
    const existingSubs = await db.collection('subcategories').find({ category: row._id }).toArray();
    const createdSubs: string[] = [];
    for (const sub of section.subcategories) {
      // A name staff archived stays archived; only one this tree itself reversed is added again.
      if (existingSubs.some(item => String(item.name).trim().toLowerCase() === sub.name.toLowerCase() && item.seedReversed !== true)) continue;
      planned(report, 'subcategories', `add subcategory ${row.name} › ${sub.name}`);
      if (write) createdSubs.push((await createSubcategory(db, { category: String(row._id), name: sub.name, nameAr: sub.nameAr }, actor))._id);
    }
    // Keep the file's order, but only for a group nobody has arranged yet.
    if (write && createdSubs.length && !existingSubs.some(item => !item.archivedAt)) await orderTaxonomy(db, { level: 'subcategory', parent: String(row._id), ids: createdSubs }, actor);
  }
  if (write && main && placed.length && !hadSections) await orderTaxonomy(db, { level: 'section', parent: String(main._id), ids: placed }, actor);
}

/** What concerns the tree as a whole, after every main category. */
async function finishTree(db: Db, plan: CategoryTreePlan, actor: string, write: boolean, report: Report) {
  for (const other of plan.otherSections) {
    const row = await db.collection('categories').findOne({ ...live, name: same(other.name) });
    if (!row || row.nameAr) continue;
    report.actions.push(`add the Arabic name of ${row.name}`);
    if (write) await updateSection(db, String(row._id), { nameAr: other.nameAr }, actor);
  }
  if (!write) return;
  // The file's order, unless staff have arranged the main categories or added their own.
  if (!await db.collection('main_categories').findOne({ ...live, position: { $exists: true } })) {
    const order: string[] = [];
    for (const wanted of plan.mainCategories) {
      const main = await db.collection('main_categories').findOne({ ...live, name: same(wanted.name) }, { projection: { _id: 1 } });
      if (main) order.push(String(main._id));
    }
    if (order.length && await db.collection('main_categories').countDocuments(live) === order.length) await orderTaxonomy(db, { level: 'main', ids: order }, actor);
  }
  await db.collection<Seed>(starterSeeds).updateOne({ _id: plan.version }, { $set: { completedAt: new Date() } });
}

/** The whole plan at once, as the script runs it. With `write: false` it only reports what applying it would do. */
export async function applyCategoryTree(db: Db, raw: unknown, write: boolean) {
  const plan = categoryTreeSchema.parse(raw), report = newReport();
  if (write) await takeSnapshot(db, plan.version);
  for (const wanted of plan.mainCategories) await applyMain(db, wanted, scriptActor, write, report);
  await finishTree(db, plan, scriptActor, write, report);
  return { actions: report.actions, skipped: report.skipped };
}

/** What the admin console would add: each main category not yet finished. Reads only. */
export async function previewStarterTree(db: Db, raw: unknown = starterTree): Promise<StarterPreview> {
  const plan = categoryTreeSchema.parse(raw), total = plan.mainCategories.length + 1;
  if (!await starterOffered(db)) return { available: false, completed: 0, total, groups: [] };
  const done = new Set((await db.collection<Seed>(starterSeeds).findOne({ _id: plan.version }))?.steps ?? []);
  const groups = await Promise.all(plan.mainCategories.filter(main => !done.has(main.name)).map(async main => {
    const report = newReport();
    await applyMain(db, main, scriptActor, false, report);
    return { name: main.name, nameAr: main.nameAr, ...report };
  }));
  return { available: true, completed: done.size, total, groups };
}

/** One step of the admin console's run: the next main category, then a closing step. A whole tree is too much for one web
 *  request. Repeating a step that was cut off adds nothing twice. */
export async function runStarterStep(db: Db, body: unknown, actor: string, raw: unknown = starterTree): Promise<StarterStep> {
  if (!starterRunSchema.safeParse(body).success) throw new HttpError(400, 'INVALID_REQUEST');
  const plan = categoryTreeSchema.parse(raw), total = plan.mainCategories.length + 1;
  // Never on top of a hierarchy staff built, and never again once finished: that could undo their later choices.
  if (!await starterOffered(db)) throw new HttpError(409, 'TAXONOMY_STARTER_UNAVAILABLE');
  await takeSnapshot(db, plan.version);
  const done = new Set((await db.collection<Seed>(starterSeeds).findOne({ _id: plan.version }))?.steps ?? []);
  const next = plan.mainCategories.find(main => !done.has(main.name)), report = newReport();
  if (next) {
    await applyMain(db, next, actor, true, report);
    await db.collection<Seed>(starterSeeds).updateOne({ _id: plan.version }, { $addToSet: { steps: next.name } });
  } else await finishTree(db, plan, actor, true, report);
  return { complete: !next, completed: done.size + 1, total, ...(next ? { name: next.name } : {}), skipped: report.skipped };
}

/** Reverses what the plan added. Anything staff have since used (a subcategory holding products, a main category holding
 *  other sections) is kept and reported. */
export async function rollbackCategoryTree(db: Db, raw: unknown, write: boolean) {
  const plan = categoryTreeSchema.parse(raw), actions: string[] = [], skipped: string[] = [];
  const snapshot = await db.collection<Seed>(starterSeeds).findOne({ _id: plan.version });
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
        if (write) { await archiveSubcategory(db, String(found._id), scriptActor); await db.collection('subcategories').updateOne({ _id: found._id }, { $set: { seedReversed: true } }); }
      }
      if (!before) {
        const products = await db.collection('products').findOne({ ...live, category: row._id });
        const others = await db.collection('subcategories').countDocuments({ ...live, category: row._id });
        // In a preview the subcategories above are still there, so only staff additions beyond them count.
        const alreadyPlanned = write ? 0 : await db.collection('subcategories').countDocuments({ ...live, category: row._id, name: { $in: section.subcategories.map(item => new RegExp(same(item.name).$regex, 'i')) } });
        if (products || kept || others > alreadyPlanned) { skipped.push(`keep category ${row.name}: it holds products or subcategories`); continue; }
        actions.push(`archive category ${row.name}`); leaving.push(String(row._id));
        if (write) { await archiveEntity(db, 'categories', String(row._id), scriptActor); await db.collection('categories').updateOne({ _id: row._id }, { $set: { seedReversed: true } }); }
        continue;
      }
      const change: Record<string, string> = {};
      if (!before.mainCategory && main && String(row.mainCategory) === String(main._id)) { actions.push(`take ${row.name} out of ${wanted.name}`); change.mainCategory = ''; leaving.push(String(row._id)); }
      if (!before.nameAr && row.nameAr === section.nameAr) { actions.push(`remove the seeded Arabic name of ${row.name}`); change.nameAr = ''; }
      if (write && Object.keys(change).length) {
        await updateSection(db, String(row._id), change, scriptActor);
        if (change.mainCategory === '') await db.collection('categories').updateOne({ _id: row._id }, { $unset: { position: '' } });
      }
    }
    if (!main || !seededMain) continue;
    const others = await db.collection('categories').find({ ...live, mainCategory: main._id }, { projection: { _id: 1 } }).toArray();
    if (others.some(row => write || !leaving.includes(String(row._id)))) { skipped.push(`keep main category ${wanted.name}: it still holds sections`); continue; }
    actions.push(`archive main category ${wanted.name}`);
    if (write) await archiveMainCategory(db, String(main._id), scriptActor);
  }
  for (const other of plan.otherSections) {
    const row = await db.collection('categories').findOne({ ...live, name: same(other.name) });
    const before = row && snapshot.sections.find(item => item.id === String(row._id));
    if (!row || !before || before.nameAr || row.nameAr !== other.nameAr) continue;
    actions.push(`remove the seeded Arabic name of ${row.name}`);
    if (write) await updateSection(db, String(row._id), { nameAr: '' }, scriptActor);
  }
  // While something is kept, so is the record of what came before, so the reversal can be finished later. Either way the
  // tree can be applied again.
  if (write && !skipped.length) await db.collection<Seed>(starterSeeds).deleteOne({ _id: plan.version });
  else if (write) await db.collection<Seed>(starterSeeds).updateOne({ _id: plan.version }, { $unset: { completedAt: '', steps: '' } });
  return { actions, skipped };
}
