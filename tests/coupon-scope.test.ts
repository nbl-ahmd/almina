import { noCategories, selectAllCategories, toggleCategory } from '../apps/web/src/lib/admin/coupon-categories.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { couponRecordSchema, couponSaveSchema, noCouponExclusions } from '@almina/contracts';
import { couponDraft, readCouponDraft, toMinor } from '../apps/web/src/lib/admin/coupon-form';
import { eligibleProductIds } from '../apps/api/src/modules/coupons/service';

const care = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa1', category: 'cccccccccccccccccccccc01', productType: 'general', contentReviewed: true };
const body = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa2', category: 'cccccccccccccccccccccc02', productType: 'general', contentReviewed: true };
const otc = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa3', category: 'cccccccccccccccccccccc01', productType: 'otc', contentReviewed: true };
const draft = { _id: 'aaaaaaaaaaaaaaaaaaaaaaa4', category: 'cccccccccccccccccccccc01', productType: 'general', contentReviewed: false };
const all = [care, body, otc, draft];

test('coupon scope narrows eligibility but never widens it past reviewed general products', () => {
  assert.deepEqual([...eligibleProductIds({}, all)], [care._id, body._id]);
  assert.deepEqual([...eligibleProductIds({ scope: { type: 'all' } }, all)], [care._id, body._id]);
  assert.deepEqual([...eligibleProductIds({ scope: { type: 'categories', categoryIds: [care.category] } }, all)], [care._id]);
  assert.deepEqual([...eligibleProductIds({ scope: { type: 'products', productIds: [body._id.toUpperCase(), otc._id] } }, all)], [body._id]);
  // A malformed stored scope falls back to "all" rather than failing the basket.
  assert.deepEqual([...eligibleProductIds({ scope: { type: 'brands', brands: ['X'] } }, all)], [care._id, body._id]);
});

test('coupon rows saved before scopes still parse, and saves validate scope ids', () => {
  const legacy = { code: 'OLD-1', enabled: true, discount: { type: 'fixed', amountMinor: 100 }, minimumMinor: 0, maximumUses: null, startsAt: null, endsAt: null, revision: 1, uses: 0 };
  const parsed = couponRecordSchema.parse(legacy);
  assert.deepEqual(parsed.scope, { type: 'all' });
  assert.equal(parsed.listed, false);
  assert.equal(parsed.title, '');
  // Rules added later default to what these rows already did.
  assert.equal(parsed.excludeSaleItems, false);
  assert.equal(parsed.perCustomerLimit, null);
  assert.deepEqual(parsed.exclude, noCouponExclusions());
  const base = { ...legacy, revision: 0 } as Record<string, unknown>; delete base.uses;
  assert.equal(couponSaveSchema.safeParse({ ...base, scope: { type: 'categories', categoryIds: [] } }).success, false);
  assert.equal(couponSaveSchema.safeParse({ ...base, scope: { type: 'products', productIds: ['not-an-id'] } }).success, false);
  assert.equal(couponSaveSchema.safeParse({ ...base, scope: { type: 'products', productIds: [care._id] }, title: 'Care offer', listed: true }).success, true);
});

const main = 'dddddddddddddddddddddd01', section = care.category, sub = 'eeeeeeeeeeeeeeeeeeeeee01';
const mainOf = new Map([[section, main]]);
// Main place elsewhere, also listed in the care section's subcategory.
const placed = { ...body, _id: 'aaaaaaaaaaaaaaaaaaaaaaa5', placements: [{ category: section, subcategory: sub }] };
const offer = { ...care, _id: 'aaaaaaaaaaaaaaaaaaaaaaa6', price: 20, sale: true, salePrice: 15 };
const ids = (rules: Parameters<typeof eligibleProductIds>[0]) => [...eligibleProductIds(rules, [care, body, placed, offer], mainOf)];

test('category rules cover main categories, subcategories and extra places only when saved that way', () => {
  assert.deepEqual(ids({ scope: { type: 'categories', categoryIds: [section] } }), [care._id, offer._id]);
  assert.deepEqual(ids({ scope: { type: 'categories', categoryIds: [section], allPlaces: true } }), [care._id, placed._id, offer._id]);
  assert.deepEqual(ids({ scope: { type: 'categories', mainCategoryIds: [main], allPlaces: true } }), [care._id, placed._id, offer._id]);
  assert.deepEqual(ids({ scope: { type: 'categories', subcategoryIds: [sub], allPlaces: true } }), [placed._id]);
});

test('exclusions beat the scope, count every place and can skip offer items', () => {
  const none = noCouponExclusions();
  assert.deepEqual(ids({ exclude: { ...none, productIds: [care._id.toUpperCase()] } }), [body._id, placed._id, offer._id]);
  assert.deepEqual(ids({ exclude: { ...none, subcategoryIds: [sub] } }), [care._id, body._id, offer._id]);
  assert.deepEqual(ids({ exclude: { ...none, mainCategoryIds: [main] } }), [body._id]);
  assert.deepEqual(ids({ scope: { type: 'products', productIds: [care._id] }, exclude: { ...none, categoryIds: [section] } }), []);
  assert.deepEqual(ids({ excludeSaleItems: true }), [care._id, body._id, placed._id]);
  // A sale flag whose price is not lower is not an offer.
  assert.equal(eligibleProductIds({ excludeSaleItems: true }, [{ ...offer, salePrice: 20 }]).size, 1);
  // Unreadable exclusions stop the coupon instead of being ignored.
  assert.throws(() => eligibleProductIds({ exclude: { productIds: ['x'] } }, [care]), { code: 'COUPON_UNAVAILABLE' });
});

test('the admin form converts money exactly, defaults new rules and reports field errors', () => {
  assert.equal(toMinor('0.29'), 29);
  assert.equal(toMinor('1234.5'), 123450);
  assert.equal(toMinor('1.005'), null);
  assert.equal(toMinor('-1'), null);
  const draft = { ...couponDraft(null), code: ' welcome10 ', amount: '10', cap: '3.75', start: '2026-01-01T00:00' };
  const saved = readCouponDraft(draft).value!;
  assert.equal(saved.code, 'WELCOME10');
  assert.equal(saved.excludeSaleItems, true);
  assert.equal(saved.perCustomerLimit, 1);
  assert.equal(saved.startsAt, '2025-12-31T20:00:00.000Z');
  assert.deepEqual(Object.keys(readCouponDraft({ ...draft, amount: '101', perCustomer: '0', end: '2025-01-01T00:00', scope: 'categories', listed: true }).errors).sort(),
    ['amount', 'end', 'perCustomer', 'scope', 'title']);
  const record = couponRecordSchema.parse({ code: 'OLD-2', enabled: true, discount: { type: 'percent', basisPoints: 1250, capMinor: null }, minimumMinor: 29, maximumUses: null, startsAt: null, endsAt: null, revision: 3, uses: 2 });
  const edited = readCouponDraft(couponDraft(record)).value!;
  assert.deepEqual([edited.excludeSaleItems, edited.perCustomerLimit, edited.minimumMinor, edited.revision], [false, null, 29, 3]);
});

test('category tree: take everything under a parent, then leave parts out', () => {
  const options = [
    { id: 'm', name: 'Main', level: 'main' as const, parent: null }, { id: 's', name: 'Section', level: 'section' as const, parent: 'm' },
    { id: 'c', name: 'Child', level: 'subcategory' as const, parent: 's' },
  ];
  const row = (id: string) => options.find(option => option.id === id)!;
  const all = selectAllCategories(options).value;
  assert.deepEqual(all.mainCategoryIds, ['m']);
  const out = toggleCategory(options, all, noCategories(), row('s'), false);
  assert.deepEqual([out.value.mainCategoryIds, out.excluded.categoryIds], [['m'], ['s']]);
  const back = toggleCategory(options, out.value, out.excluded, row('s'), true);
  assert.deepEqual([back.value.categoryIds, back.excluded.categoryIds], [[], []]);
  const parent = toggleCategory(options, { ...noCategories(), subcategoryIds: ['c'] }, noCategories(), row('m'), true);
  assert.deepEqual([parent.value.mainCategoryIds, parent.value.subcategoryIds], [['m'], []]);
  // Exclusions set elsewhere survive ticking and unticking a parent; only a mixed parent's click takes everything.
  const unticked = toggleCategory(options, out.value, out.excluded, row('m'), false);
  assert.deepEqual([unticked.value, unticked.excluded], [noCategories(), out.excluded]);
  const ticked = toggleCategory(options, noCategories(), out.excluded, row('m'), true);
  assert.deepEqual([ticked.value.mainCategoryIds, ticked.excluded], [['m'], out.excluded]);
  assert.deepEqual(toggleCategory(options, ticked.value, ticked.excluded, row('m'), true, true).excluded, noCategories());
  // Without a left-out list a covered row cannot be removed on its own.
  assert.deepEqual(toggleCategory(options, all, null, row('s'), false).value.mainCategoryIds, ['m']);
});
