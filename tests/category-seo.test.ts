import assert from 'node:assert/strict';
import { test } from 'node:test';
import { taxonomySeoSchema, taxonomySeoUpdateSchema, productMoveSchema, taxonomySeoLimits } from '../packages/contracts/src/index';
import { parseSeoBody, searchPreview, seoOr, seoParts, seoSummary } from '../apps/web/src/lib/catalog/category-seo';
import { buildCategoryTree, findInTree, nodeHref, readTaxonomyData } from '../apps/web/src/lib/catalog/taxonomy';
import { accessPolicy } from '../apps/web/src/lib/admin/policy';
import { brandDescription, brandSearchCopy } from '../apps/web/src/lib/seo-copy';

const id = (digit: string) => digit.repeat(24);

test('empty staff copy keeps today\'s generated title and description exactly', () => {
  const defaults = { title: 'Hair Care Products Online in UAE & Ras Al Khaimah', description: 'Explore hair care at Al Mina.', h1: 'Hair Care' };
  assert.deepEqual(seoSummary(undefined, defaults), { ...defaults, body: [] });
  assert.deepEqual(seoSummary({ title: '  ', description: '', h1: '\n' }, defaults), { ...defaults, body: [] });
  const custom = seoSummary({ title: 'Hair care in RAK', body: 'Hello' }, defaults);
  assert.equal(custom.title, 'Hair care in RAK'); assert.equal(custom.description, defaults.description);
  assert.equal(seoOr(undefined, 'x'), 'x');
});

test('page copy renders only paragraphs, headings, lists and links to the shop\'s own pages', () => {
  const blocks = parseSeoBody('Intro line one\nsame paragraph.\n\n## Choosing\n- First\n- Second [Shampoo](/categories/shampoo--abc)\n\nClosing.');
  assert.deepEqual(blocks.map(block => block.type), ['p', 'h', 'ul', 'p']);
  assert.deepEqual(blocks[0], { type: 'p', text: 'Intro line one same paragraph.' });
  assert.deepEqual(seoParts('See [Shampoo](/categories/s--1) now'), ['See ', { text: 'Shampoo', href: '/categories/s--1' }, ' now']);
  // Anything that is not a path on this site stays as inert text.
  assert.deepEqual(seoParts('[x](https://evil.example) [y](//evil.example)'), ['[x](https://evil.example) [y](//evil.example)']);
  assert.deepEqual(parseSeoBody(undefined), []);
});

test('the search preview shows the brand once and clips long copy', () => {
  const preview = searchPreview('Shampoo in Ras Al Khaimah', 'x'.repeat(300), 'https://alminapharmacy.com', '/categories/shampoo--1');
  assert.equal(preview.title, 'Shampoo in Ras Al Khaimah | Al Mina Pharmacy');
  assert.equal(preview.description.length, 155); assert.equal(preview.descriptionLength, 300);
  assert.equal(preview.url, 'alminapharmacy.com/categories/shampoo--1');
  assert.equal(searchPreview('A | Al Mina Pharmacy', 'd', 'https://x.ae', '/').title, 'A | Al Mina Pharmacy');
});

test('copy is validated: lengths, no markup, no outside links, no stray fields', () => {
  assert.ok(taxonomySeoSchema.safeParse({ title: 'a'.repeat(taxonomySeoLimits.title) }).success);
  for (const bad of [{ title: 'a'.repeat(taxonomySeoLimits.title + 1) }, { body: '<b>x</b>' }, { body: '[a](http://x.test)' }, { body: '[a](//x.test)' }, { other: 'x' }])
    assert.equal(taxonomySeoSchema.safeParse(bad).success, false, JSON.stringify(bad));
  assert.equal(taxonomySeoUpdateSchema.safeParse({ level: 'bad', id: id('1'), seo: {} }).success, false);
  assert.equal(productMoveSchema.safeParse({ category: id('1'), ids: [id('2'), id('2')] }).success, false, 'duplicate ids are refused');
  assert.deepEqual(productMoveSchema.parse({ category: id('1'), ids: [id('2')] }), { category: id('1'), subcategory: '', dryRun: false, ids: [id('2')] });
});

test('renaming keeps the page identity: the old address names the same place and the new address differs', () => {
  const tree = (name: string) => buildCategoryTree(readTaxonomyData({
    mainCategories: [{ _id: id('1'), name: 'Beauty' }], sections: [{ _id: id('2'), name: 'Hair Care', mainCategory: id('1') }],
    subcategories: [{ _id: id('3'), category: id('2'), name }],
  }));
  const before = findInTree(tree('Shampoo'), id('3'))!.subcategory!, oldAddress = nodeHref(before);
  const after = findInTree(tree('Shampoos & Washes'), id('3'))!.subcategory!;
  assert.equal(after._id, before._id);
  assert.notEqual(nodeHref(after), oldAddress, 'the page then permanently redirects the old slug to the new address');
  assert.ok(oldAddress.endsWith(`--${id('3')}`) && nodeHref(after).endsWith(`--${id('3')}`));
  assert.equal(nodeHref(after), '/categories/shampoos-washes--' + id('3'));
});

test('every new taxonomy route needs an administrator at the website gateway', () => {
  for (const [method, path] of [['PUT', 'taxonomy/seo'], ['POST', 'taxonomy/move'], ['POST', 'taxonomy/move/undo']] as const) {
    assert.equal(accessPolicy(method, path), 'admin', `${method} ${path}`);
  }
});

test('brand pages use the search phrasing until staff write their own wording', () => {
  const phrased = 'Buy Optimum Nutrition/ON Products Online in UAE & Ras Al Khaimah';
  const saved = { title: 'Optimum Nutrition/ON', slug: 'optimum-nutrition-on', revision: 3,
    description: 'Shop Optimum Nutrition/ON products at Al Mina Pharmacy in Ras Al Khaimah. Compare current prices, pack sizes and availability.' };
  assert.deepEqual(brandSearchCopy(saved), { title: phrased, description: brandDescription('Optimum Nutrition/ON') });
  assert.equal(brandSearchCopy({ ...saved, revision: 0, description: 'generated' }).title, phrased);
  const written = { ...saved, title: 'Optimum Nutrition protein range', description: 'Our own words about the range.' };
  assert.deepEqual(brandSearchCopy(written), { title: written.title, description: written.description });
});
