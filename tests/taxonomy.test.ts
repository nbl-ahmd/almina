import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogueContextParams, placementEditSchema, productPlacementLimit, productPlacementsFieldSchema, readCatalogueContext, type Taxonomy } from '../packages/contracts/src/index';
import { safePath } from '../apps/web/src/lib/analytics/policy';
import { accessPolicy, categoryConflict, project, upstreamQuery } from '../apps/web/src/lib/admin/policy';
import { catalogMutationTags } from '../apps/web/src/lib/admin/gateway-policy';
import { placementOptions, parsePlacement, savedPlacement } from '../apps/web/src/lib/admin/taxonomy-options';
import { catalogContentTags, catalogReadPolicy } from '../apps/web/src/lib/catalog/cache-policy';
import { categoryHref, readCategory, readProduct } from '../apps/web/src/lib/catalog/model';
import { buildCategoryTree, categoryTrail, findInTree, localName, nodeHref, offeredCategories, offeredSections, productPlace, productPlaceChips, readTaxonomyData } from '../apps/web/src/lib/catalog/taxonomy';
import { categoryContent } from '../apps/web/src/lib/catalog/category-content';
import { NextRequest } from 'next/server';
import { proxy } from '../apps/web/src/proxy';

const id = (digit: string) => digit.repeat(24);
const beauty = id('1'), hair = id('2'), general = id('3'), shampoo = id('4'), empty = id('5'), conditioner = id('6');
const raw = {
  mainCategories: [{ _id: beauty, name: 'Beauty Care', nameAr: 'العناية بالجمال' }, { _id: empty, name: 'Nothing inside' }],
  sections: [{ _id: hair, name: 'Hair Care', mainCategory: beauty }, { _id: general, name: 'General' }],
  subcategories: [{ _id: shampoo, category: hair, name: 'Shampoo', nameAr: 'شامبو' }, { _id: conditioner, category: hair, name: 'Conditioner', disabled: true }],
};

test('the hierarchy groups sections, keeps unplaced ones reachable and ignores hidden or malformed records', () => {
  const data = readTaxonomyData({ ...raw, sections: [...raw.sections, { name: 'No identifier' }, null] });
  assert.equal(data.sections.length, 2);
  assert.equal(data.subcategories.length, 1, 'a hidden subcategory is never offered to shoppers');
  const tree = buildCategoryTree(data);
  assert.deepEqual(tree.mains.map(main => main.name), ['Beauty Care'], 'a main category without a visible section is not offered');
  assert.deepEqual(tree.unplaced.map(section => section.name), ['General']);
  assert.equal(findInTree(tree, shampoo)!.section!._id, hair);
  assert.equal(findInTree(tree, general)!.main, null);
  assert.equal(findInTree(tree, empty), null);
  assert.equal(findInTree(tree, conditioner), null);
  // An older API answers "not found", which reads as no hierarchy at all.
  assert.deepEqual(buildCategoryTree(readTaxonomyData(null)), { mains: [], unplaced: [] });
});

test('names follow the language while addresses stay stable and share the category route', () => {
  const tree = buildCategoryTree(readTaxonomyData(raw));
  const place = findInTree(tree, shampoo)!;
  assert.equal(localName(place.subcategory!, 'ar'), 'شامبو');
  assert.equal(localName(place.section!, 'ar'), 'Hair Care', 'a missing Arabic name falls back to English');
  assert.equal(nodeHref(place.subcategory!), `/categories/shampoo--${shampoo}`);
  assert.deepEqual(categoryTrail(place, 'ar').map(step => step.path), [`/categories/beauty-care--${beauty}`, `/categories/hair-care--${hair}`, `/categories/shampoo--${shampoo}`]);
  assert.equal(categoryHref({ _id: hair, name: 'Hair Care' }), `/categories/hair-care--${hair}`, 'existing section links are unchanged');
  // Category addresses reach analytics by name at every level (owner decision, 6 Dec 2026).
  for (const path of [nodeHref(place.main!), nodeHref(place.subcategory!), '/categories/more']) assert.equal(safePath(path), path);
});

test('a product trail uses its subcategory only when it belongs to the product section', () => {
  const tree = buildCategoryTree(readTaxonomyData(raw));
  const category = { _id: hair, name: 'Hair Care' };
  assert.deepEqual(categoryTrail(productPlace(tree, { category, subcategory: shampoo }), 'en').map(step => step.name), ['Beauty Care', 'Hair Care', 'Shampoo']);
  assert.deepEqual(categoryTrail(productPlace(tree, { category: { _id: general, name: 'General' }, subcategory: shampoo }), 'en').map(step => step.name), ['General']);
  assert.deepEqual(categoryTrail(productPlace(tree, { category, subcategory: conditioner }), 'en').map(step => step.name), ['Beauty Care', 'Hair Care']);
  assert.deepEqual(categoryTrail(productPlace({ mains: [], unplaced: [] }, { category }), 'en').map(step => step.name), ['Hair Care']);
});

test('menus offer what is on sale, while every address keeps resolving', () => {
  const data = readTaxonomyData({ ...raw,
    sections: [...raw.sections, { _id: id('7'), name: 'Nothing yet', mainCategory: beauty, empty: true }, { _id: id('8'), name: 'Unplaced and empty', empty: true }],
    subcategories: [{ _id: shampoo, category: hair, name: 'Shampoo', empty: true }, { _id: conditioner, category: hair, name: 'Conditioner' }] });
  const tree = buildCategoryTree(data);
  assert.deepEqual(offeredSections(tree.mains[0]!.sections).map(section => [section.name, section.subcategories.map(item => item.name)]), [['Hair Care', ['Conditioner']]]);
  assert.equal(findInTree(tree, id('7'))!.section!.name, 'Nothing yet');
  assert.equal(findInTree(tree, shampoo)!.subcategory!.name, 'Shampoo');
  const categories = tree.mains[0]!.sections.concat(tree.unplaced);
  assert.deepEqual(offeredCategories(tree, categories).map(item => item.name), ['Hair Care', 'General']);
  // Before there is any main category, category lists are exactly as they were.
  assert.equal(offeredCategories({ mains: [], unplaced: tree.unplaced }, categories).length, categories.length);
});

test('category notes follow the language and search with the English words', () => {
  const english = categoryContent('Hair Care'), arabic = categoryContent('Hair Care', 'ar', 'العناية بالشعر');
  assert.match(arabic.description, /العناية بالشعر/);
  assert.doesNotMatch(`${arabic.description}${arabic.body}${arabic.faqs.map(faq => faq.question + faq.answer).join('')}`, /[A-Za-z]{4,}/);
  assert.deepEqual(arabic.topics.map(topic => topic.q), english.topics.map(topic => topic.label));
  assert.equal(categoryContent('Something new', 'ar').topics.length, 0);
});

test('only the public category menu may be reused; every other API answer stays private', async () => {
  const cache = async (path: string) => (await proxy(new NextRequest('http://localhost:3000' + path))).headers.get('cache-control');
  assert.equal(await cache('/api/category-menu?locale=en'), null, 'the route sets its own caching');
  for (const path of ['/api/category-menu/other', '/api/search/suggest', '/api/admin/taxonomy']) assert.equal(await cache(path), 'private, no-store', path);
});

test('records saved before the hierarchy still read, and a malformed new field hides nothing', () => {
  const category = { _id: hair, name: 'Hair Care' };
  assert.deepEqual(readCategory(category), category);
  assert.equal(readCategory({ ...category, mainCategory: 'nonsense', position: 'first' })!.name, 'Hair Care');
  const product = { _id: id('a'), product_id: 'PD1', name: 'Item', category, price: 1, stock: 1 };
  assert.equal(readProduct(product)!.subcategory, undefined);
  assert.equal(readProduct({ ...product, subcategory: null })!.name, 'Item');
  assert.equal(readProduct({ ...product, subcategory: shampoo })!.subcategory, shampoo);
});

test('the product editor offers full paths, never a main category, and keeps only a matching saved subcategory', () => {
  const taxonomy: Taxonomy = { ...raw, mainCategories: raw.mainCategories.slice(0, 1) };
  assert.deepEqual(placementOptions(taxonomy).map(option => option.label), [
    'Beauty Care › Hair Care (no subcategory)', 'Beauty Care › Hair Care › Shampoo', 'Beauty Care › Hair Care › Conditioner (hidden)', 'General',
  ]);
  assert.deepEqual(parsePlacement(placementOptions(taxonomy)[1]!.value), { category: hair, subcategory: shampoo });
  assert.deepEqual(parsePlacement(general), { category: general, subcategory: '' });
  assert.equal(savedPlacement(taxonomy, hair, shampoo), `${hair}:${shampoo}`);
  assert.equal(savedPlacement(taxonomy, general, shampoo), general);
});

test('only administrators reach hierarchy changes, which refresh the shop and pass reviewed refusals', () => {
  assert.equal(accessPolicy('GET', 'taxonomy'), 'admin');
  for (const [method, path] of [['POST', 'taxonomy/main-categories'], ['PUT', `taxonomy/sections/${hair}`], ['DELETE', `taxonomy/subcategories/${hair}`], ['PUT', 'taxonomy/order'], ['POST', 'taxonomy/products'], ['POST', 'taxonomy/placements']] as const) {
    assert.equal(accessPolicy(method, path), 'admin', path);
    assert.deepEqual(catalogMutationTags(method, path), [catalogContentTags.categories, catalogContentTags.products], path);
  }
  assert.equal(accessPolicy('DELETE', `taxonomy/sections/${hair}`), undefined, 'a section is archived through the category route');
  assert.equal(accessPolicy('POST', 'taxonomy/anything'), undefined);
  assert.equal(upstreamQuery('taxonomy', new URLSearchParams()), '');
  assert.equal(upstreamQuery('taxonomy', new URLSearchParams({ counts: '1' })), 'counts=1');
  assert.throws(() => upstreamQuery('taxonomy', new URLSearchParams({ filter: '{}' })));
  assert.throws(() => upstreamQuery('taxonomy', new URLSearchParams({ counts: 'all' })));
  assert.deepEqual(project({ mainCategories: [{ _id: beauty, name: 'x', secret: 'no' }] }), { mainCategories: [{ _id: beauty, name: 'x' }] });
  assert.equal(categoryConflict('taxonomy/sections', { code: 'TAXONOMY_NAME_TAKEN' }), 'TAXONOMY_NAME_TAKEN');
  assert.equal(categoryConflict(`category/disable/${hair}`, { code: 'TAXONOMY_MAIN_HIDDEN' }), 'TAXONOMY_MAIN_HIDDEN');
  assert.equal(categoryConflict('orders/x', { code: 'TAXONOMY_NAME_TAKEN' }), null);
  assert.equal(categoryConflict('taxonomy/sections', { code: 'SOMETHING_ELSE' }), null);
  const cached = catalogReadPolicy('/api/taxonomy', true);
  assert.ok('next' in cached);
  assert.deepEqual(cached.next, { ...(catalogReadPolicy('/api/category', true) as typeof cached).next, tags: [catalogContentTags.categories, catalogContentTags.products] }, 'refreshed by category and product saves');
});

test('the admin product list keeps a subcategory filter in its address', () => {
  const context = readCatalogueContext({ category: hair, subcategory: 'none' });
  assert.equal(catalogueContextParams(context).toString(), `category=${hair}&subcategory=none`);
  assert.equal(readCatalogueContext({ subcategory: '{"$ne":null}' }).subcategory, undefined);
  assert.match(upstreamQuery('products/catalogue', new URLSearchParams({ category: hair, subcategory: shampoo })), new RegExp(`subcategory=${shampoo}`));
});

test('extra places are a short list of section and optional subcategory, accepted as JSON or as form text', () => {
  const place = { category: hair, subcategory: shampoo };
  assert.deepEqual(productPlacementsFieldSchema.parse([place, { category: hair }]), [place, { category: hair }]);
  assert.deepEqual(productPlacementsFieldSchema.parse(JSON.stringify([place])), [place]);
  assert.deepEqual(productPlacementsFieldSchema.parse('[]'), []);
  assert.equal(productPlacementsFieldSchema.safeParse(Array.from({ length: productPlacementLimit + 1 }, () => place)).success, false);
  assert.equal(productPlacementsFieldSchema.safeParse([{ category: 'x' }]).success, false);
  assert.equal(productPlacementsFieldSchema.safeParse([{ ...place, price: 1 }]).success, false);
  assert.equal(productPlacementsFieldSchema.safeParse('not json').success, false);
  assert.equal(placementEditSchema.safeParse({ action: 'add', place, ids: [hair] }).success, true);
  assert.equal(placementEditSchema.safeParse({ action: 'add', place, ids: [hair, hair] }).success, false);
  assert.equal(placementEditSchema.safeParse({ action: 'replace', place, ids: [hair] }).success, false);
  assert.deepEqual(project({ placements: [{ category: hair, subcategory: shampoo, secret: 'no' }] }), { placements: [{ category: hair, subcategory: shampoo }] });
});

test('a product card names its own place first, then each extra place, once and only where shoppers can see them', () => {
  const tree = buildCategoryTree(readTaxonomyData({
    mainCategories: [{ _id: beauty, name: 'Beauty Care' }], sections: [{ _id: hair, name: 'Hair Care', nameAr: 'العناية بالشعر', mainCategory: beauty }, { _id: general, name: 'General' }],
    subcategories: [{ _id: shampoo, category: hair, name: 'Shampoo' }],
  }));
  const category = { _id: hair, name: 'Hair Care' };
  assert.deepEqual(productPlaceChips(tree, { category, subcategory: shampoo }, 'en').map(chip => chip.label), ['Shampoo']);
  assert.deepEqual(productPlaceChips(tree, { category }, 'ar').map(chip => chip.label), ['العناية بالشعر']);
  const extra = productPlaceChips(tree, { category, subcategory: shampoo, placements: [{ category: general }, { category: hair, subcategory: shampoo }, { category: hair }, { category: 'f'.repeat(24) }, { category: general }] }, 'en');
  assert.deepEqual(extra.map(chip => chip.label), ['Shampoo', 'General', 'Hair Care'], 'repeats and places that are not visible are left out');
  assert.match(extra[0]!.href, new RegExp(`${shampoo}$`));
});
