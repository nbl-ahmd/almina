import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { MongoClient, ObjectId, type Db } from 'mongodb';
import { adminCatalogue } from '../apps/api/src/modules/catalog/admin-catalogue';
import { categoryArtwork, retainedCatalogQuery, retainedCategoryList, retainedProductList } from '../apps/api/src/modules/catalog/compatibility-reads';
import { createCatalogProduct } from '../apps/api/src/modules/catalog/creation';
import {
  archiveMainCategory, archiveSubcategory, assignSubcategory, createMainCategory, editPlacements, createSection, createSubcategory, orderTaxonomy,
  readTaxonomy, removeTaxonomyImage, updateMainCategory, updateSection, updateSubcategory, updateTaxonomySeo, moveProducts, undoProductMove,
} from '../apps/api/src/modules/catalog/taxonomy';
import { eligibleProductIds } from '../apps/api/src/modules/coupons/service';
import { updateProductInventory } from '../apps/api/src/modules/inventory/adjustments';
import { artworkTickets, commitArtwork } from '../apps/api/src/modules/media/artwork';
import { toggleCatalogVisibility } from '../apps/api/src/modules/media/metadata';
import { currentFilter, withSections } from '../apps/api/src/modules/search/policy';
import { searchQuerySchema } from '../packages/contracts/src/search';
import { applyCategoryTree, previewStarterTree, rollbackCategoryTree, runStarterStep } from '../apps/api/src/modules/catalog/starter-tree';
import { starterTree } from '../apps/api/src/modules/catalog/starter-tree-plan';

const uri = process.env.COMMERCE_TEST_URI;
const actor = new ObjectId().toHexString();
const photo = 'https://res.cloudinary.com/synthetic/image/upload/v1/item.webp';

async function database() {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect(), db = client.db('almina_taxonomy_' + randomUUID().replaceAll('-', ''));
  await db.collection('stores').insertOne({ name: 'Synthetic' });
  return { db, close: async () => { await db.dropDatabase(); await client.close(); } };
}
let barcodes = 0; // every new product gets its own barcode: a barcode already in use is refused
const newProduct = (category: ObjectId | string, extra: Record<string, unknown> = {}) => ({ name: 'Synthetic product', category: String(category), barcode: `x${++barcodes}`, price: '10', stock: '5', ...extra });
const publicList = (db: Db, filter: Record<string, unknown>) => retainedProductList(db, retainedCatalogQuery({ filter: JSON.stringify(filter) }, 'products'));
const stored = async (db: Db, name: string) => (await db.collection('categories').findOne({ name }))!;

test('records saved before the hierarchy read unchanged, and the three levels can be built over them', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const hair = new ObjectId(), legacy = new ObjectId();
    await db.collection('categories').insertOne({ _id: hair, name: 'Hair Care' });
    await db.collection('products').insertOne({ _id: legacy, product_id: 'PD1', name: 'Old shampoo', category: hair, price: 10, stock: 2 });
    const before = await readTaxonomy(db);
    assert.deepEqual(before, { mainCategories: [], subcategories: [], sections: [{ _id: String(hair), name: 'Hair Care' }] });
    assert.equal((await publicList(db, {})).length, 1);

    const { _id: beauty } = await createMainCategory(db, { name: 'Beauty Care', nameAr: 'العناية بالجمال' }, actor);
    await assert.rejects(createMainCategory(db, { name: ' beauty care ' }, actor), { code: 'TAXONOMY_NAME_TAKEN' });
    await updateSection(db, String(hair), { mainCategory: beauty, nameAr: 'العناية بالشعر' }, actor);
    await assert.rejects(createSection(db, { name: 'hair care' }, actor), { code: 'TAXONOMY_NAME_TAKEN' });
    const { _id: lips } = await createSection(db, { name: 'Lip Care', mainCategory: beauty }, actor);
    const { _id: shampoo } = await createSubcategory(db, { category: String(hair), name: 'Shampoo' }, actor);
    await assert.rejects(createSubcategory(db, { category: String(hair), name: 'SHAMPOO' }, actor), { code: 'TAXONOMY_NAME_TAKEN' });
    // The same name is fine under another section.
    await createSubcategory(db, { category: lips, name: 'Shampoo' }, actor);
    await assert.rejects(createSubcategory(db, { category: new ObjectId().toHexString(), name: 'Orphan' }, actor), { code: 'NOT_FOUND' });
    await assert.rejects(createMainCategory(db, { name: 'x', disabled: true }, actor), { code: 'INVALID_REQUEST' });

    const tree = await readTaxonomy(db);
    assert.equal(tree.mainCategories[0]!.nameAr, 'العناية بالجمال');
    assert.equal(tree.sections.find(item => item._id === String(hair))!.mainCategory, beauty);
    assert.equal(tree.subcategories.find(item => item._id === shampoo)!.category, String(hair));
    assert.equal(tree.sections.some(item => 'hiddenWithMain' in item || 'productCount' in item), false);
    // The ordinary category list carries the placement for the storefront.
    const listed = await retainedCategoryList(db, retainedCatalogQuery({}, 'categories'));
    assert.equal(String(listed.find(item => item.name === 'Hair Care')!.mainCategory), beauty);
    assert.equal((await readTaxonomy(db, true, true)).sections.find(item => item._id === String(hair))!.productCount, 1);
    // Product numbers are counted only when a staff screen asks.
    for (const read of [await readTaxonomy(db, true), await readTaxonomy(db, false, true)]) assert.equal(read.sections.some(item => 'productCount' in item), false);
    // An Arabic name can be removed again.
    await updateSection(db, String(hair), { nameAr: '' }, actor);
    assert.equal('nameAr' in await stored(db, 'Hair Care'), false);
    assert.ok(await db.collection('catalog_audit').countDocuments({ collection: 'subcategories' }) >= 2);
  } finally { await close(); }
});

test('a product names a subcategory of its own section only, and section behaviour is unchanged by it', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const { _id: hair } = await createSection(db, { name: 'Hair Care' }, actor);
    const { _id: skin } = await createSection(db, { name: 'Skincare' }, actor);
    const { _id: shampoo } = await createSubcategory(db, { category: hair, name: 'Shampoo' }, actor);
    const { _id: serum } = await createSubcategory(db, { category: skin, name: 'Serum' }, actor);

    await assert.rejects(createCatalogProduct(db, newProduct(hair, { subcategory: serum }), actor), { code: 'INVALID_REQUEST' });
    assert.equal(await db.collection('products').countDocuments(), 0, 'a refused pair writes nothing');
    const placed = await createCatalogProduct(db, newProduct(hair, { subcategory: shampoo }), actor);
    const plain = await createCatalogProduct(db, newProduct(hair, { name: 'Plain', subcategory: '' }), actor);
    const read = async (id: ObjectId) => (await db.collection('products').findOne({ _id: id }))!;
    assert.ok((await read(placed._id)).subcategory instanceof ObjectId);
    assert.equal('subcategory' in await read(plain._id), false);

    // A shopper is offered a subcategory only once something in it is on sale.
    const offered = async () => (await readTaxonomy(db)).subcategories.map(item => [item.name, item.empty === true]);
    assert.deepEqual(await offered(), [['Serum', true], ['Shampoo', false]]);
    await db.collection('products').updateOne({ _id: placed._id }, { $set: { disabled: true } });
    assert.deepEqual(await offered(), [['Serum', true], ['Shampoo', true]]);
    await db.collection('products').updateOne({ _id: placed._id }, { $set: { disabled: false } });
    // Browsing: the subcategory narrows, the section still lists everything.
    assert.deepEqual((await publicList(db, { category: hair, subcategory: shampoo })).map(item => String(item._id)), [String(placed._id)]);
    assert.equal((await publicList(db, { category: hair })).length, 2);
    assert.equal(String((await publicList(db, { subcategory: shampoo }))[0]!.subcategory), shampoo);
    assert.equal((await adminCatalogue(db, { category: hair, subcategory: 'none' })).total, 1);
    assert.equal((await adminCatalogue(db, { category: hair, subcategory: shampoo })).total, 1);
    // A coupon limited to the section still covers a product placed in a subcategory.
    const products = [await read(placed._id), await read(plain._id)].map(product => ({ ...product, productType: 'general', contentReviewed: true }));
    assert.equal(eligibleProductIds({ scope: { type: 'categories', categoryIds: [hair] } }, products).size, 2);
    assert.equal(eligibleProductIds({ scope: { type: 'categories', categoryIds: [shampoo] } }, products).size, 0, 'coupons stay limited by section');

    const update = (id: ObjectId, body: Record<string, unknown>) => updateProductInventory(db, String(id), body, actor);
    await assert.rejects(update(placed._id, { subcategory: serum }), { code: 'INVALID_REQUEST' });
    await assert.rejects(update(placed._id, { category: skin, subcategory: shampoo }), { code: 'INVALID_REQUEST' });
    // Saving only what is already stored, or only a removal, is accepted and changes nothing else.
    await update(placed._id, { subcategory: shampoo });
    await update(placed._id, {});
    await update(placed._id, { price: '11' });
    assert.equal(String((await read(placed._id)).subcategory), shampoo, 'leaving the field out keeps it');
    await update(placed._id, { subcategory: '' });
    assert.equal('subcategory' in await read(placed._id), false);
    await update(placed._id, { subcategory: shampoo });
    const moved = await update(placed._id, { category: skin });
    assert.equal('subcategory' in moved, false);
    assert.equal('subcategory' in await read(placed._id), false, 'moving section clears the old subcategory');
    await update(placed._id, { category: hair, subcategory: shampoo });
    assert.equal(String((await read(placed._id)).subcategory), shampoo);

    // Occupied subcategories cannot move or be removed; hiding is always possible.
    await assert.rejects(updateSubcategory(db, shampoo, { category: skin }, actor), { code: 'TAXONOMY_NOT_EMPTY' });
    await assert.rejects(archiveSubcategory(db, shampoo, actor), { code: 'TAXONOMY_NOT_EMPTY' });
    await updateSubcategory(db, shampoo, { hidden: true }, actor);
    assert.equal((await readTaxonomy(db)).subcategories.some(item => item._id === shampoo), false);
    assert.equal((await publicList(db, { category: hair })).length, 2, 'hiding a subcategory keeps its products on sale');

    // Bulk placement never moves a product between sections.
    const other = await createCatalogProduct(db, newProduct(skin, { name: 'Other section' }), actor);
    const request = { category: hair, subcategory: shampoo, ids: [String(plain._id), String(placed._id), String(other._id), new ObjectId().toHexString()] };
    const first = await assignSubcategory(db, request, actor);
    assert.deepEqual(first.results.map(item => [item.ok, item.changed]), [[true, true], [true, false], [false, false], [false, false]]);
    assert.equal('subcategory' in await read(other._id), false);
    assert.equal(String((await read(other._id)).category), skin);
    assert.deepEqual((await assignSubcategory(db, request, actor)).results.map(item => item.changed), [false, false, false, false]);
    await assignSubcategory(db, { ...request, subcategory: '' }, actor);
    assert.equal(await db.collection('products').countDocuments({ subcategory: { $exists: true } }), 0);
    await assert.rejects(assignSubcategory(db, { ...request, subcategory: serum }, actor), { code: 'INVALID_REQUEST' });
    await archiveSubcategory(db, shampoo, actor);
    await assert.rejects(createCatalogProduct(db, newProduct(hair, { subcategory: shampoo }), actor), { code: 'INVALID_REQUEST' });
  } finally { await close(); }
});

test('hiding a main category hides its sections and their products, and showing it restores only those', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const { _id: medicines } = await createMainCategory(db, { name: 'Medicines' }, actor);
    const { _id: care } = await createMainCategory(db, { name: 'Care' }, actor);
    const { _id: fever } = await createSection(db, { name: 'Fever', mainCategory: medicines }, actor);
    const { _id: pain } = await createSection(db, { name: 'Pain Relief', mainCategory: medicines }, actor);
    await createCatalogProduct(db, newProduct(fever), actor);
    await toggleCatalogVisibility(db, 'categories', pain, actor);
    assert.equal((await publicList(db, {})).filter(item => item.category).length, 1);

    await updateMainCategory(db, medicines, { hidden: true }, actor);
    assert.deepEqual([(await stored(db, 'Fever')).disabled, (await stored(db, 'Fever')).hiddenWithMain], [true, true]);
    assert.equal((await stored(db, 'Pain Relief')).hiddenWithMain, undefined);
    assert.equal((await retainedProductList(db, retainedCatalogQuery({ disabledCat: 'false' }, 'products'))).length, 0);
    assert.deepEqual((await readTaxonomy(db)).mainCategories.map(item => item.name), ['Care']);
    assert.equal((await readTaxonomy(db)).sections.length, 0);
    assert.equal((await readTaxonomy(db, true)).sections.length, 2);
    await assert.rejects(toggleCatalogVisibility(db, 'categories', fever, actor), { code: 'TAXONOMY_MAIN_HIDDEN' });
    // A section created inside a hidden main category starts hidden with it.
    await createSection(db, { name: 'Cold', mainCategory: medicines }, actor);
    assert.equal((await stored(db, 'Cold')).hiddenWithMain, true);
    // Moving out restores it; moving back hides it again.
    await updateSection(db, fever, { mainCategory: care }, actor);
    assert.equal((await stored(db, 'Fever')).disabled, false);
    await updateSection(db, fever, { mainCategory: medicines }, actor);
    assert.equal((await stored(db, 'Fever')).hiddenWithMain, true);

    await updateMainCategory(db, medicines, { hidden: false }, actor);
    assert.deepEqual([(await stored(db, 'Fever')).disabled, (await stored(db, 'Cold')).disabled, (await stored(db, 'Pain Relief')).disabled], [false, false, true]);
    await assert.rejects(archiveMainCategory(db, medicines, actor), { code: 'TAXONOMY_NOT_EMPTY' });
    await updateSection(db, fever, { mainCategory: '' }, actor);
    assert.equal('mainCategory' in await stored(db, 'Fever'), false);
    await updateSection(db, pain, { mainCategory: '' }, actor);
    await updateSection(db, String((await stored(db, 'Cold'))._id), { mainCategory: '' }, actor);
    await archiveMainCategory(db, medicines, actor);
    assert.deepEqual((await readTaxonomy(db, true)).mainCategories.map(item => item.name), ['Care']);
  } finally { await close(); }
});

test('a main category lists everything in its visible sections, in the list and in search', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const { _id: medicines } = await createMainCategory(db, { name: 'Medicines' }, actor);
    const { _id: care } = await createMainCategory(db, { name: 'Care' }, actor);
    const { _id: fever } = await createSection(db, { name: 'Fever', mainCategory: medicines }, actor);
    const { _id: pain } = await createSection(db, { name: 'Pain Relief', mainCategory: medicines }, actor);
    const { _id: unused } = await createSection(db, { name: 'Allergy', mainCategory: medicines }, actor);
    const { _id: hair } = await createSection(db, { name: 'Hair Care', mainCategory: care }, actor);
    const { _id: syrup } = await createSubcategory(db, { category: fever, name: 'Syrups' }, actor);
    await createCatalogProduct(db, newProduct(fever, { name: 'Fever syrup', subcategory: syrup }), actor);
    await createCatalogProduct(db, newProduct(fever, { name: 'Fever tablet' }), actor);
    await createCatalogProduct(db, newProduct(pain, { name: 'Pain tablet' }), actor);
    await createCatalogProduct(db, newProduct(hair, { name: 'Shampoo' }), actor);
    const names = async (filter: Record<string, unknown>) => (await publicList(db, filter)).map(item => String(item.name)).sort();
    assert.deepEqual(await names({ mainCategory: medicines }), ['Fever syrup', 'Fever tablet', 'Pain tablet']);
    assert.deepEqual(await names({ mainCategory: medicines, category: pain }), ['Pain tablet']);
    assert.deepEqual(await names({ mainCategory: medicines, category: hair }), [], 'a section of another main category adds nothing');
    assert.deepEqual(await names({ mainCategory: new ObjectId().toHexString() }), []);
    assert.throws(() => retainedCatalogQuery({ filter: JSON.stringify({ mainCategory: { $ne: null } }) }, 'products'), { code: 'INVALID_REQUEST' });

    // Menus under main categories skip sections with nothing on sale; staff reads are not marked.
    const marked = Object.fromEntries((await readTaxonomy(db)).sections.map(item => [item.name, item.empty === true]));
    assert.deepEqual(marked, { Fever: false, 'Pain Relief': false, Allergy: true, 'Hair Care': false });
    assert.equal((await readTaxonomy(db, true)).sections.some(item => item.empty !== undefined), false);
    assert.ok(unused);

    // Search is narrowed the same way, and never widens when the sections have not been looked up.
    const input = searchQuerySchema.parse({ q: 'tablet', mainCategory: medicines });
    assert.equal(await db.collection('products').countDocuments(currentFilter(input)), 0);
    assert.equal(await db.collection('products').countDocuments(currentFilter(await withSections(db, input))), 3);

    await toggleCatalogVisibility(db, 'categories', pain, actor);
    assert.deepEqual(await names({ mainCategory: medicines }), ['Fever syrup', 'Fever tablet'], 'a hidden section is left out');
    assert.equal(await db.collection('products').countDocuments(currentFilter(await withSections(db, input))), 2);
    await updateMainCategory(db, medicines, { hidden: true }, actor);
    assert.deepEqual(await names({ mainCategory: medicines }), []);
  } finally { await close(); }
});

test('ordering needs the whole group, and pictures go straight to storage', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const { _id: first } = await createMainCategory(db, { name: 'First' }, actor);
    const { _id: second } = await createMainCategory(db, { name: 'Second' }, actor);
    const names = async () => (await readTaxonomy(db)).mainCategories.map(item => item.name);
    await assert.rejects(orderTaxonomy(db, { level: 'main', ids: [second] }, actor), { code: 'TAXONOMY_CHANGED' });
    await assert.rejects(orderTaxonomy(db, { level: 'main', ids: [second, second] }, actor), { code: 'TAXONOMY_CHANGED' });
    await orderTaxonomy(db, { level: 'main', ids: [second, first] }, actor);
    assert.deepEqual(await names(), ['Second', 'First']);
    const section = new ObjectId();
    await db.collection('categories').insertOne({ _id: section, name: 'Legacy' });
    const { _id: newer } = await createSection(db, { name: 'Aardvark' }, actor);
    await orderTaxonomy(db, { level: 'section', parent: '', ids: [String(section), newer] }, actor);
    assert.deepEqual((await readTaxonomy(db)).sections.map(item => item.name), ['Legacy', 'Aardvark']);
    const { _id: one } = await createSubcategory(db, { category: newer, name: 'One' }, actor);
    const { _id: two } = await createSubcategory(db, { category: newer, name: 'Two' }, actor);
    await orderTaxonomy(db, { level: 'subcategory', parent: newer, ids: [two, one] }, actor);
    assert.deepEqual((await readTaxonomy(db)).subcategories.map(item => item.name), ['Two', 'One']);

    const config = { cloudName: 'synthetic', apiKey: '123456', apiSecret: 'synthetic-not-a-secret' };
    const storage: typeof fetch = async input => {
      const publicId = decodeURIComponent(String(input).split('/upload/')[1]!);
      return Response.json({ public_id: publicId, version: 1, resource_type: 'image', type: 'upload', format: 'webp', width: 500, height: 500, bytes: 100,
        secure_url: `https://res.cloudinary.com/synthetic/image/upload/v1/${publicId}.webp` });
    };
    const upload = async (kind: string, targetId: string) => {
      const uploadKey = randomUUID();
      artworkTickets(config, { kind, uploadKey, count: 1 }, 'admin');
      const request = { kind, uploadKey, targetId };
      const result = await commitArtwork(db, request, actor, 'admin', config, storage);
      assert.deepEqual(await commitArtwork(db, request, actor, 'admin', config, storage), result);
      return result.image;
    };
    const icon = await upload('main-category-icon', first), banner = await upload('main-category-banner', first), tile = await upload('subcategory', one);
    const tree = await readTaxonomy(db);
    assert.deepEqual([tree.mainCategories.find(item => item._id === first)!.iconImage, tree.mainCategories.find(item => item._id === first)!.bannerImage], [icon, banner]);
    assert.deepEqual(tree.subcategories.find(item => item._id === one)!.cloudinaryImages, [tile]);
    await assert.rejects(commitArtwork(db, { kind: 'subcategory', uploadKey: randomUUID(), targetId: new ObjectId().toHexString() }, actor, 'admin', config, storage), { code: 'NOT_FOUND' });
    assert.throws(() => artworkTickets(config, { kind: 'subcategory', uploadKey: randomUUID(), count: 1 }, 'user'), { code: 'FORBIDDEN' });
    await removeTaxonomyImage(db, { level: 'subcategory', id: one, slot: 'tile' }, actor);
    assert.equal((await readTaxonomy(db)).subcategories.find(item => item._id === one)!.cloudinaryImages, undefined);

    const product = await createCatalogProduct(db, newProduct(newer, { subcategory: one }), actor);
    await db.collection('products').updateOne({ _id: product._id }, { $set: { cloudinaryImages: [photo] } });
    assert.deepEqual((await categoryArtwork(db)).map(row => String(row._id)).sort(), [newer, one].sort());
  } finally { await close(); }
});

test('the starter hierarchy is a dry run by default, idempotent, respects staff choices and reverses', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const hair = new ObjectId(), skin = new ObjectId(), fever = new ObjectId(), general = new ObjectId(), product = new ObjectId();
    await db.collection('categories').insertMany([{ _id: hair, name: 'Hair Care' }, { _id: skin, name: 'Skincare' }, { _id: fever, name: 'Fever' }, { _id: general, name: 'General' }]);
    await db.collection('products').insertOne({ _id: product, product_id: 'PD1', name: 'Item', category: hair, price: 5, stock: 1 });
    const { _id: own } = await createMainCategory(db, { name: 'Chosen by staff' }, actor);
    await updateSection(db, String(skin), { mainCategory: own }, actor);
    const original = await db.collection('categories').find().sort({ _id: 1 }).toArray();

    const preview = await applyCategoryTree(db, starterTree, false);
    assert.ok(preview.actions.includes('place Hair Care in Beauty Care'));
    assert.ok(preview.skipped.some(line => line.includes('Skincare: staff already placed it')));
    assert.deepEqual(await db.collection('categories').find().sort({ _id: 1 }).toArray(), original, 'a dry run writes nothing');
    assert.equal(await db.collection('main_categories').countDocuments(), 1);
    assert.equal(await db.collection('category_tree_seeds').countDocuments(), 0);

    await applyCategoryTree(db, starterTree, true);
    const tree = await readTaxonomy(db, true);
    // Main categories with a category to hold are added; "General" stays unplaced but gets its Arabic name.
    assert.deepEqual(tree.mainCategories.map(item => item.name).sort(), ['Beauty Care', 'Chosen by staff', 'Medicines', 'Sports Nutrition']);
    assert.equal(tree.sections.find(item => item.name === 'General')!.nameAr, 'عام');
    // Only the categories marked for creation are added: the Sports Nutrition sections, in the file's order.
    const sports = tree.mainCategories.find(item => item.name === 'Sports Nutrition')!._id;
    assert.deepEqual(tree.sections.filter(item => item.mainCategory === sports).map(item => item.name),
      ['Proteins', 'Amino Acids', 'Protein Bars & Drinks', 'Pre-Workout & Energy', 'Weight Management', 'Sports Accessories']);
    assert.equal(tree.sections.find(item => item.name === 'Skincare')!.mainCategory, own);
    assert.equal(tree.sections.find(item => item.name === 'General')!.mainCategory, undefined);
    assert.equal(tree.sections.length, 10, 'no other category is created');
    // Every name staff did not type themselves has an Arabic form.
    assert.deepEqual([...tree.mainCategories, ...tree.sections, ...tree.subcategories].filter(item => item.name !== 'Chosen by staff' && item.name !== 'Skincare' && !item.nameAr).map(item => item.name), []);
    // The category called "Diaper" holds adult products, so the starter file keeps it away from baby care.
    const starter = starterTree as { mainCategories: { name: string; sections: { name: string }[] }[] };
    assert.deepEqual(starter.mainCategories.filter(main => main.sections.some(section => section.name === 'Diaper')).map(main => main.name), ['Home Healthcare']);
    assert.deepEqual(tree.subcategories.filter(item => item.category === String(hair)).slice(0, 2).map(item => item.name), ['Shampoo', 'Conditioner']);
    assert.deepEqual(await db.collection('products').findOne({ _id: product }), { _id: product, product_id: 'PD1', name: 'Item', category: hair, price: 5, stock: 1 });
    assert.deepEqual((await applyCategoryTree(db, starterTree, true)).actions, [], 'running it again changes nothing');

    // Something staff started using is kept by the reversal.
    const shampoo = tree.subcategories.find(item => item.category === String(hair) && item.name === 'Shampoo')!._id;
    await assignSubcategory(db, { category: String(hair), subcategory: shampoo, ids: [String(product)] }, actor);
    const reversal = await rollbackCategoryTree(db, starterTree, false);
    assert.ok(reversal.actions.includes('take Hair Care out of Beauty Care'));
    assert.ok(reversal.actions.includes('archive main category Medicines'));
    assert.ok(reversal.actions.includes('archive category Proteins'));
    assert.ok(reversal.actions.includes('archive main category Sports Nutrition'));
    assert.equal((await readTaxonomy(db, true)).mainCategories.length, 4, 'a rollback preview writes nothing');
    assert.equal((await readTaxonomy(db, true)).sections.length, 10);
    const done = await rollbackCategoryTree(db, starterTree, true);
    assert.ok(done.skipped.some(line => line.includes('Hair Care › Shampoo')));
    const after = await readTaxonomy(db, true);
    assert.deepEqual(after.mainCategories.map(item => item.name), ['Chosen by staff']);
    assert.deepEqual(after.subcategories.map(item => item.name), ['Shampoo']);
    assert.deepEqual(after.sections.map(item => item.name).sort(), ['Fever', 'General', 'Hair Care', 'Skincare']);
    assert.equal(after.sections.find(item => item.name === 'Skincare')!.mainCategory, own);
    assert.equal('nameAr' in (await db.collection('categories').findOne({ _id: hair }))!, false);
    assert.equal('mainCategory' in (await db.collection('categories').findOne({ _id: hair }))!, false);
    // It can be applied again after a reversal.
    await applyCategoryTree(db, starterTree, true);
    const again = await readTaxonomy(db, true);
    assert.equal(again.subcategories.some(item => item.name === 'Conditioner'), true);
    assert.equal(again.sections.filter(item => item.name === 'Proteins').length, 1);
  } finally { await close(); }
});

test('the admin console adds the starter hierarchy in steps, once, and never over a hierarchy staff built', { skip: !uri }, async () => {
  const { db, close } = await database();
  const other = await database();
  try {
    const names = ['Hair Care', 'Skincare', 'Fever', 'General'];
    const rows = names.map(name => ({ _id: new ObjectId(), name }));
    await db.collection('categories').insertMany(rows.map(row => ({ ...row })));
    await other.db.collection('categories').insertMany(rows.map(row => ({ ...row })));

    assert.equal((await readTaxonomy(db, true, true)).starterAvailable, true);
    assert.equal('starterAvailable' in (await readTaxonomy(db)), false, 'shoppers are told nothing about it');
    const preview = await previewStarterTree(db, starterTree);
    assert.equal(preview.available, true);
    assert.equal(preview.completed, 0);
    assert.equal(preview.total, preview.groups.length + 1);
    assert.equal(preview.groups.find(group => group.name === 'Beauty Care')!.counts.placed, 2);
    assert.equal(await db.collection('category_tree_seeds').countDocuments(), 0, 'a preview writes nothing');
    assert.equal(await db.collection('main_categories').countDocuments(), 0);
    await assert.rejects(runStarterStep(db, { step: 3 }, actor), { status: 400 });

    const first = await runStarterStep(db, {}, actor);
    assert.deepEqual([first.complete, first.completed, first.name], [false, 1, 'Beauty Care']);
    // A run that stopped is offered again and carries on from where it was, although a main category now exists.
    assert.equal((await readTaxonomy(db, true, true)).starterAvailable, true);
    const rest = await previewStarterTree(db);
    assert.equal(rest.completed, 1);
    assert.equal(rest.groups.some(group => group.name === 'Beauty Care'), false);
    let last = first;
    while (!last.complete) last = await runStarterStep(db, {}, actor);
    assert.equal(last.completed, last.total);

    // Step by step gives the same tree as the script's single run.
    await applyCategoryTree(other.db, starterTree, true);
    const shape = async (target: Db) => {
      const tree = await readTaxonomy(target, true);
      const name = new Map<string, string>([...tree.mainCategories, ...tree.sections].map(item => [item._id, item.name]));
      return { mains: tree.mainCategories.map(item => [item.name, item.nameAr, item.position]),
        sections: tree.sections.map(item => [item.name, item.nameAr, item.position, name.get(item.mainCategory ?? '') ?? '']),
        subcategories: tree.subcategories.map(item => [name.get(item.category), item.name, item.nameAr, item.position]) };
    };
    assert.deepEqual(await shape(db), await shape(other.db));
    assert.equal(await db.collection('catalog_audit').countDocuments({ actor: '000000000000000000000000' }), 0);
    assert.ok(await db.collection('catalog_audit').countDocuments({ actor }), 'the administrator is recorded');

    // Once finished it is gone, so renaming something never brings the old name back.
    assert.equal((await readTaxonomy(db, true, true)).starterAvailable, false);
    assert.deepEqual(await previewStarterTree(db), { available: false, completed: 0, total: last.total, groups: [] });
    await assert.rejects(runStarterStep(db, {}, actor), { status: 409, code: 'TAXONOMY_STARTER_UNAVAILABLE' });
    assert.equal((await readTaxonomy(other.db, true, true)).starterAvailable, false, 'the script finishes it too');
    // A reversal offers it again.
    await rollbackCategoryTree(db, starterTree, true);
    assert.equal((await readTaxonomy(db, true, true)).starterAvailable, true);
  } finally { await close(); await other.close(); }
});

test('the starter hierarchy is not offered over main categories staff created', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    await db.collection('categories').insertOne({ _id: new ObjectId(), name: 'Hair Care' });
    await createMainCategory(db, { name: 'Chosen by staff' }, actor);
    assert.equal((await readTaxonomy(db, true, true)).starterAvailable, false);
    assert.equal((await previewStarterTree(db)).available, false);
    await assert.rejects(runStarterStep(db, {}, actor), { status: 409 });
    assert.equal(await db.collection('main_categories').countDocuments(), 1);
    assert.equal(await db.collection('category_tree_seeds').countDocuments(), 0);
  } finally { await close(); }
});

test('the script adds no empty main category when staff placed all of its categories elsewhere', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const hair = new ObjectId();
    await db.collection('categories').insertOne({ _id: hair, name: 'Hair Care' });
    const { _id: own } = await createMainCategory(db, { name: 'Chosen by staff' }, actor);
    await updateSection(db, String(hair), { mainCategory: own }, actor);
    const result = await applyCategoryTree(db, starterTree, true);
    assert.ok(result.skipped.some(line => line.includes('Hair Care: staff already placed it elsewhere')));
    const tree = await readTaxonomy(db, true);
    assert.equal(tree.mainCategories.some(item => item.name === 'Beauty Care'), false);
    assert.equal(tree.sections.find(item => item.name === 'Hair Care')!.mainCategory, own);
    assert.ok(tree.subcategories.some(item => item.category === String(hair)), 'its subcategories are still added');
  } finally { await close(); }
});

test('a product is listed in its main place and its extra places, once on every page, without changing price, stock or address', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const { _id: medicines } = await createMainCategory(db, { name: 'Medicines' }, actor);
    const { _id: supplements } = await createMainCategory(db, { name: 'Supplements' }, actor);
    const { _id: self } = await createSection(db, { name: 'Self medication', mainCategory: medicines }, actor);
    const { _id: minerals } = await createSection(db, { name: 'Minerals', mainCategory: supplements }, actor);
    const { _id: concern } = await createSection(db, { name: 'Health concern', mainCategory: supplements }, actor);
    const { _id: fever } = await createSubcategory(db, { category: self, name: 'Fever' }, actor);
    const { _id: cold } = await createSubcategory(db, { category: self, name: 'Cold and flu' }, actor);
    const { _id: magnesium } = await createSubcategory(db, { category: minerals, name: 'Magnesium' }, actor);
    const { _id: heart } = await createSubcategory(db, { category: concern, name: 'Heart health' }, actor);
    const read = async (id: ObjectId) => (await db.collection('products').findOne({ _id: id }))!;
    const ids = async (filter: Record<string, unknown>) => (await publicList(db, filter)).map(item => String(item._id));

    // A product saved before placements existed has no field and is listed in its main place only.
    const old = await createCatalogProduct(db, newProduct(self, { name: 'Old', subcategory: fever }), actor);
    assert.equal('placements' in await read(old._id), false);

    const cold1 = await createCatalogProduct(db, newProduct(self, { name: 'Cold medicine', subcategory: fever, price: '12.5',
      placements: [{ category: self, subcategory: cold }, { category: concern, subcategory: heart }, { category: self, subcategory: cold }, { category: self, subcategory: fever }, { category: self }] }), actor);
    const stored = (await read(cold1._id)).placements as { category: ObjectId; subcategory?: ObjectId }[];
    assert.deepEqual(stored.map(item => [String(item.category), String(item.subcategory)]), [[self, cold], [concern, heart]], 'repeats and the main place are dropped');

    // Every page lists it once.
    assert.deepEqual((await ids({ subcategory: cold })), [String(cold1._id)]);
    assert.deepEqual((await ids({ category: self, subcategory: cold })), [String(cold1._id)]);
    assert.deepEqual((await ids({ category: concern })), [String(cold1._id)]);
    assert.deepEqual((await ids({ subcategory: fever })).sort(), [String(old._id), String(cold1._id)].sort());
    assert.equal((await ids({ category: self })).filter(id => id === String(cold1._id)).length, 1);
    assert.equal((await ids({ mainCategory: supplements })).filter(id => id === String(cold1._id)).length, 1);
    assert.equal((await ids({ mainCategory: medicines })).length, 2);
    assert.deepEqual(await ids({ category: minerals }), []);
    // The same filter reaches search.
    const searchMatches = (input: Record<string, unknown>) => db.collection('products').countDocuments(currentFilter(input as never));
    assert.equal(await searchMatches({ category: concern }), 1);
    assert.equal(await searchMatches({ subcategory: cold }), 1);
    // The shop's product cards name each place from the same record; products without extras carry no field.
    assert.equal((await publicList(db, { subcategory: cold }))[0]!.placements.length, 2);
    assert.equal('placements' in (await publicList(db, { subcategory: fever })).find(item => String(item._id) === String(old._id))!, false);

    // Counts include a product once per section and subcategory, however many of its places fall in the same one.
    const tree = await readTaxonomy(db, true, true);
    const count = (list: { _id: string; productCount?: number | undefined }[], id: string) => list.find(item => item._id === id)!.productCount;
    assert.equal(count(tree.sections, self), 2);
    assert.equal(count(tree.sections, concern), 1);
    assert.equal(count(tree.sections, minerals), 0);
    assert.equal(count(tree.subcategories, cold), 1);
    assert.equal(count(tree.subcategories, fever), 2);
    // A shopper is offered a place only when something in it is on sale.
    const offered = (await readTaxonomy(db)).subcategories.filter(item => item.empty !== true).map(item => item.name).sort();
    assert.deepEqual(offered, ['Cold and flu', 'Fever', 'Heart health']);

    // The admin list: "listed in" includes extras, "none" is about the main place.
    assert.equal((await adminCatalogue(db, { category: concern }, { places: true })).items[0]!.extraPlaces, 2);
    assert.equal((await adminCatalogue(db, { category: concern })).items[0]!.extraPlaces, undefined, 'only sent when asked for');
    assert.equal((await adminCatalogue(db, { subcategory: cold })).total, 1);
    assert.equal((await adminCatalogue(db, { category: self, subcategory: 'none' })).total, 0);

    // Refused: a subcategory of another section, a missing section, more than ten, an archived subcategory.
    const update = (id: ObjectId, body: Record<string, unknown>) => updateProductInventory(db, String(id), body, actor);
    await assert.rejects(update(cold1._id, { placements: [{ category: self, subcategory: heart }] }), { code: 'INVALID_REQUEST' });
    await assert.rejects(update(cold1._id, { placements: [{ category: new ObjectId().toHexString() }] }), { code: 'INVALID_REQUEST' });
    await assert.rejects(update(cold1._id, { placements: Array.from({ length: 11 }, () => ({ category: minerals })) }), { code: 'INVALID_REQUEST' });
    await assert.rejects(update(cold1._id, { placements: [{ category: minerals, extra: true }] }), { code: 'INVALID_REQUEST' });
    assert.equal(((await read(cold1._id)).placements as unknown[]).length, 2, 'a refused save writes nothing');

    // Saving: leaving the field out keeps it; the same list again changes nothing; the form sends JSON text.
    const before = await read(cold1._id);
    await update(cold1._id, { name: 'Cold medicine 2' });
    await update(cold1._id, { placements: [{ category: concern, subcategory: heart }, { category: self, subcategory: cold }] });
    await update(cold1._id, { placements: JSON.stringify([{ category: self, subcategory: cold }, { category: concern, subcategory: heart }]) });
    const after = await read(cold1._id);
    assert.deepEqual(after.placements, before.placements);
    assert.equal(after.price, before.price); assert.equal(after.stock, before.stock); assert.equal(String(after.category), String(before.category));
    // Moving the main place keeps the extras; a place equal to the new main place becomes redundant but harmless.
    await update(cold1._id, { category: minerals, placements: [{ category: self, subcategory: cold }, { category: minerals }] });
    assert.deepEqual(((await read(cold1._id)).placements as { category: ObjectId }[]).map(item => String(item.category)), [self]);
    await update(cold1._id, { category: self, subcategory: fever, placements: [{ category: self, subcategory: cold }, { category: concern, subcategory: heart }] });

    // An occupied subcategory cannot be removed or moved, whether the product's main place or an extra one is in it.
    await assert.rejects(archiveSubcategory(db, cold, actor), { code: 'TAXONOMY_NOT_EMPTY' });
    await assert.rejects(updateSubcategory(db, heart, { category: minerals }, actor), { code: 'TAXONOMY_NOT_EMPTY' });
    // Hiding one only hides its page: the product stays on sale where it is still listed.
    await updateSubcategory(db, cold, { hidden: true }, actor);
    assert.equal((await ids({ category: self })).includes(String(cold1._id)), true);

    // Bulk: add and remove one place, repeatable, the main place is never touched, and the cap holds.
    const second = await createCatalogProduct(db, newProduct(self, { name: 'Second', subcategory: fever, stock: '7' }), actor);
    const request = { action: 'add', place: { category: minerals, subcategory: magnesium }, ids: [String(second._id), String(cold1._id), new ObjectId().toHexString()] };
    assert.deepEqual((await editPlacements(db, request, actor)).results.map(item => [item.ok, item.changed]), [[true, true], [true, true], [false, false]]);
    assert.deepEqual((await editPlacements(db, request, actor)).results.map(item => item.changed), [false, false, false]);
    assert.deepEqual((await editPlacements(db, { ...request, place: { category: self, subcategory: fever } }, actor)).results.map(item => item.changed), [false, false, false], 'the main place is not repeated');
    assert.equal(await ids({ subcategory: magnesium }).then(list => list.length), 2);
    const secondNow = await read(second._id);
    assert.equal(secondNow.stock, 7); assert.equal(String(secondNow.subcategory), fever);
    await editPlacements(db, { ...request, action: 'remove' }, actor);
    assert.equal('placements' in await read(second._id), false, 'an emptied list is removed');
    assert.equal(((await read(cold1._id)).placements as unknown[]).length, 2);
    await assert.rejects(editPlacements(db, { ...request, place: { category: self, subcategory: heart } }, actor), { code: 'INVALID_REQUEST' });
    await assert.rejects(editPlacements(db, { ...request, ids: [] }, actor), { code: 'INVALID_REQUEST' });
    await db.collection('products').updateOne({ _id: second._id }, { $set: { placements: Array.from({ length: 10 }, () => ({ category: concern })) } });
    assert.equal((await editPlacements(db, request, actor)).results[0]!.ok, false, 'ten extra places is the most');
    assert.ok(await db.collection('catalog_audit').countDocuments({ reason: 'Bulk placement change' }) >= 2);

    // Hiding a section hides the product there; the product's own section still decides whether it is on sale at all.
    await db.collection('categories').updateOne({ _id: new ObjectId(concern) }, { $set: { disabled: true } });
    assert.equal((await readTaxonomy(db)).sections.some(item => item._id === concern), false);
  } finally { await close(); }
});

test('search page copy saves, is whole-replaced, clears, and is validated', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const { _id: main } = await createMainCategory(db, { name: 'Beauty Care' }, actor);
    const hair = new ObjectId();
    await db.collection('categories').insertOne({ _id: hair, name: 'Hair Care' });
    const { _id: shampoo } = await createSubcategory(db, { category: String(hair), name: 'Shampoo' }, actor);
    const copy = { title: 'Shampoo in Ras Al Khaimah', description: 'Compare shampoo.', h1: 'Shampoo', body: 'Intro.\n\n## Choosing\n- [Hair care](/categories/hair-care--abc)' };
    for (const [level, id] of [['main', main], ['section', String(hair)], ['subcategory', shampoo]] as const) {
      assert.equal((await updateTaxonomySeo(db, { level, id, seo: copy }, actor)).changed, true);
      assert.equal((await updateTaxonomySeo(db, { level, id, seo: copy }, actor)).changed, false, 'repeating changes nothing');
    }
    const read = await readTaxonomy(db);
    assert.deepEqual(read.sections.find(item => item._id === String(hair))!.seo, copy);
    assert.deepEqual(read.subcategories[0]!.seo, copy);
    assert.deepEqual(read.mainCategories[0]!.seo, copy);
    // The whole copy is replaced: a field left out is removed, and empty text clears it.
    await updateTaxonomySeo(db, { level: 'section', id: String(hair), seo: { title: 'Only a title', body: '   ' } }, actor);
    assert.deepEqual((await readTaxonomy(db)).sections[0]!.seo, { title: 'Only a title' });
    await updateTaxonomySeo(db, { level: 'section', id: String(hair), seo: {} }, actor);
    assert.equal('seo' in (await readTaxonomy(db)).sections[0]!, false);
    assert.ok(await db.collection('catalog_audit').countDocuments({ reason: 'Update search page copy' }) >= 4);
    for (const bad of [{ title: 'x'.repeat(71) }, { body: '<script>alert(1)</script>' }, { body: '[x](https://evil.example)' }, { body: '[x](//evil.example)' }, { unknown: 'x' }])
      await assert.rejects(updateTaxonomySeo(db, { level: 'section', id: String(hair), seo: bad }, actor), { code: 'INVALID_REQUEST' });
    await assert.rejects(updateTaxonomySeo(db, { level: 'section', id: new ObjectId().toHexString(), seo: {} }, actor), { code: 'NOT_FOUND' });
    // Naming is untouched by copy edits.
    assert.equal((await readTaxonomy(db)).sections[0]!.name, 'Hair Care');
  } finally { await close(); }
});

test('bulk move previews, applies, repeats safely and undoes without touching price or stock', { skip: !uri }, async () => {
  const { db, close } = await database();
  try {
    const hair = new ObjectId(), skin = new ObjectId();
    await db.collection('categories').insertMany([{ _id: hair, name: 'Hair Care' }, { _id: skin, name: 'Skin Care' }]);
    const { _id: shampoo } = await createSubcategory(db, { category: String(hair), name: 'Shampoo' }, actor);
    const { _id: serum } = await createSubcategory(db, { category: String(skin), name: 'Serum' }, actor);
    const a = new ObjectId(), b = new ObjectId(), c = new ObjectId();
    await db.collection('products').insertMany([
      { _id: a, name: 'A', category: skin, price: 10, salePrice: 8, stock: 4 },
      { _id: b, name: 'B', category: hair, subcategory: new ObjectId(shampoo), price: 20, stock: 0, disabled: true },
      { _id: c, name: 'C', category: skin, price: 30, stock: 9, archivedAt: new Date() },
    ]);
    const snapshot = async () => (await db.collection('products').find({}, { projection: { price: 1, salePrice: 1, stock: 1, disabled: 1 } }).sort({ _id: 1 }).toArray());
    const frozen = await snapshot();
    const request = { category: String(hair), subcategory: shampoo, ids: [String(a), String(b), String(c), new ObjectId().toHexString()] };
    const preview = await moveProducts(db, { ...request, dryRun: true }, actor);
    assert.deepEqual([preview.dryRun, preview.changed, preview.sectionChanges, preview.batch], [true, 1, 1, '']);
    assert.equal(String((await db.collection('products').findOne({ _id: a }))!.category), String(skin), 'a preview writes nothing');
    assert.equal(await db.collection('catalog_audit').countDocuments({ reason: 'Bulk move' }), 0);

    const applied = await moveProducts(db, request, actor);
    assert.deepEqual(applied.results.map(item => [item.ok, item.changed]), [[true, true], [true, false], [false, false], [false, false]]);
    assert.match(applied.batch, /^[a-f0-9]{24}$/);
    const moved = (await db.collection('products').findOne({ _id: a }))!;
    assert.equal(String(moved.category), String(hair)); assert.equal(String(moved.subcategory), shampoo);
    assert.deepEqual(await snapshot(), frozen, 'price, sale price, stock and visibility are unchanged');
    assert.equal((await moveProducts(db, request, actor)).changed, 0, 'repeating changes nothing');
    assert.equal((await moveProducts(db, request, actor)).batch, '');
    await assert.rejects(moveProducts(db, { ...request, subcategory: serum }, actor), { code: 'INVALID_REQUEST' });
    await assert.rejects(moveProducts(db, { ...request, category: new ObjectId().toHexString(), subcategory: '' }, actor), { code: 'NOT_FOUND' });

    // Staff edit the product after the move: undo leaves it alone.
    await db.collection('products').updateOne({ _id: a }, { $set: { subcategory: new ObjectId(shampoo), category: skin } });
    const undone = await undoProductMove(db, { batch: applied.batch }, actor);
    assert.equal(undone.changed, 0);
    assert.equal(String((await db.collection('products').findOne({ _id: a }))!.category), String(skin));
    await db.collection('products').updateOne({ _id: a }, { $set: { subcategory: new ObjectId(shampoo), category: hair } });
    assert.equal((await undoProductMove(db, { batch: applied.batch }, actor)).changed, 1);
    const restored = (await db.collection('products').findOne({ _id: a }))!;
    assert.equal(String(restored.category), String(skin)); assert.equal('subcategory' in restored, false);
    assert.equal((await undoProductMove(db, { batch: applied.batch }, actor)).changed, 0, 'undoing twice changes nothing');
    assert.deepEqual(await snapshot(), frozen);
    await assert.rejects(undoProductMove(db, { batch: new ObjectId().toHexString() }, actor), { code: 'NOT_FOUND' });
    // Unassigned products are counted per section for staff.
    assert.equal((await readTaxonomy(db, true, true)).sections.find(item => item._id === String(skin))!.unassignedCount, 1, 'archived products are not counted');
  } finally { await close(); }
});
