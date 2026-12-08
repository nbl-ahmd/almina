import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryDescription, categoryFacts, leadingBrands } from '../apps/web/src/lib/catalog/category-facts';
import type { Product } from '../apps/web/src/lib/catalog/model';

const base: Product = { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', product_id: 'PD1', name: 'Cream', category: { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'Face Cream' }, price: 60, stock: 3 };
const item = (patch: Partial<Product>): Product => ({ ...base, ...patch });

test('a complete first page states the in-stock count, leading brands and the price range', () => {
  const products = [item({ brand: 'CeraVe', price: 45 }), item({ brand: 'CeraVe', price: 90 }), item({ brand: 'Bioderma', price: 70 }), item({ brand: 'Avene', price: 999, stock: 0 })];
  const text = categoryFacts('Face Cream', products, false)!;
  assert.match(text, /has 3 products in stock in Face Cream, from CeraVe and Bioderma\./);
  assert.match(text, /Current prices range from AED 45\.00 to AED 90\.00\./);
  assert.ok(!text.includes('Avene') && !text.includes('999'), 'out-of-stock products are not described');
});

test('a listing that continues on another page gives no exact count or price range', () => {
  const text = categoryFacts('Vitamins', [item({ brand: 'Centrum', price: 20 }), item({ brand: 'Solgar', price: 80 })], true)!;
  assert.match(text, /^Shop 30\+ products in Vitamins at/);
  assert.ok(!/vitamins products/i.test(text), 'a plural category name is not followed by "products"');
  assert.match(text, /from brands including Centrum and Solgar/);
  assert.ok(!/AED/.test(text), 'no price figure from a partial page');
});

test('prices follow the shop\'s active-sale rule', () => {
  assert.match(categoryFacts('Face Cream', [item({ sale: true, salePrice: 30 })], false)!, /The current price is AED 30\.00\./);
  assert.match(categoryFacts('Face Cream', [item({ sale: false, salePrice: 30 })], false)!, /The current price is AED 60\.00\./);
});

test('nothing in stock gives no facts, so the page keeps its ordinary intro', () => {
  assert.equal(categoryFacts('Face Cream', [], false), null);
  assert.equal(categoryFacts('Face Cream', [item({ stock: 0 })], false), null);
});

test('Arabic pages get Arabic facts with the same rules', () => {
  const text = categoryFacts('كريم الوجه', [item({ brand: 'CeraVe', price: 45 }), item({ brand: 'Bioderma', price: 70 })], false, 'ar')!;
  assert.match(text, /^2 منتجات متوفرة من كريم الوجه/);
  assert.match(text, /CeraVe وBioderma|Bioderma وCeraVe/);
  assert.ok(!/[A-Za-z]{4,} (products|prices)/.test(text), 'no English sentence on an Arabic page');
  assert.ok(!/\.\u200f?\./.test(text), 'no doubled full stop after the dirham sign');
});

test('brands are ranked by in-stock products, then name, and products without a brand are ignored', () => {
  const products = [item({ brand: 'Zeta' }), item({ brand: 'Zeta' }), item({ brand: 'Alpha' }), item({ familyBrand: 'Beta' }), item({}), item({ brand: 'Gone', stock: 0 })];
  assert.deepEqual(leadingBrands(products), ['Zeta', 'Alpha', 'Beta']);
});

test('the search description names brands but never prices, and falls back when it cannot', () => {
  const fallback = 'Explore face cream at Al Mina Pharmacy.';
  const text = categoryDescription('Face Cream', [item({ brand: 'CeraVe' }), item({ brand: 'La Roche-Posay' })], fallback);
  assert.equal(text, 'Shop Face Cream from CeraVe and La Roche-Posay at Al Mina Pharmacy in Ras Al Khaimah. Compare current prices, pack sizes and availability.');
  assert.ok(!/AED/.test(text));
  assert.equal(categoryDescription('Face Cream', [item({})], fallback), fallback);
  const long = 'A very long brand name that goes on and on';
  const short = categoryDescription('Face Cream', [item({ brand: long + ' one' }), item({ brand: long + ' two' }), item({ brand: long + ' three' })], fallback);
  assert.ok(short.length <= 155, 'drops brands until it fits a search result');
});
