import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uaeInput, uaeValue } from '../apps/web/src/lib/admin/uae-time';
import { carouselLanguages } from '../apps/web/src/lib/admin/banner-carousel';
import { orderTotal, readStatusCounts, statusCount } from '../apps/web/src/lib/admin/dashboard';
import { buttonVariants, selectClass } from '../apps/web/src/components/admin/shadcn/styles';

test('schedule times are typed in UAE time and stored in UTC', () => {
  assert.equal(uaeValue('2026-12-31T21:30'), '2026-12-31T17:30:00.000Z');
  assert.equal(uaeInput('2026-12-31T21:30:00.000Z'), '2027-01-01T01:30');
  for (const stored of ['2026-01-01T00:00:00.000Z', '2028-02-29T20:15:00.000Z']) assert.equal(uaeValue(uaeInput(stored)), stored);
  for (const empty of ['', 'not a date']) { assert.equal(uaeValue(empty), null); assert.equal(uaeInput(empty), ''); }
  assert.equal(uaeInput(null), '');
});

test('the carousel label follows the storefront: newest first, own language, eight slots', () => {
  const banners = Array.from({ length: 12 }, (_, index) => ({ _id: `b${index}`, image: 'a.webp', locale: index % 3 === 0 ? 'en' : index % 3 === 1 ? 'ar' : null }));
  const shown = carouselLanguages(banners);
  assert.deepEqual(shown.get('b0'), ['English']);
  assert.deepEqual(shown.get('b1'), ['Arabic']);
  assert.deepEqual(shown.get('b2'), ['English', 'Arabic']);
  assert.equal([...shown.values()].filter(list => list.includes('English')).length, 8);
  assert.equal([...shown.values()].filter(list => list.includes('Arabic')).length, 8);
  assert.equal(carouselLanguages(Array.from({ length: 9 }, (_, index) => ({ _id: String(index), image: 'a.webp' }))).has('8'), false);
  assert.equal(carouselLanguages([{ _id: 'blank' }]).size, 0);
});

test('order totals show two decimals for numbers and older text amounts', () => {
  assert.equal(orderTotal(253.5), '253.50'); assert.equal(orderTotal('1253.5'), '1,253.50'); assert.equal(orderTotal(0), '0.00');
  for (const bad of ['', 'n/a', null, undefined, Number.NaN]) assert.equal(orderTotal(bad), '—');
});

test('a partial count answer is refused instead of shown as zero', () => {
  assert.deepEqual(readStatusCounts({ pending: 4, confirmed: 5, packed: 3, dispatched: 57, review: 1 }), { pending: 4, confirmed: 5, packed: 3, dispatched: 57 });
  for (const bad of [null, {}, { pending: 1, confirmed: 1, packed: 1 }, { pending: -1, confirmed: 0, packed: 0, dispatched: 0 }]) assert.throws(() => readStatusCounts(bad));
  assert.equal(statusCount(999), '999'); assert.equal(statusCount(1000), '1,000+');
});

test('the dropdown arrow is one class name, and controls are thumb-sized on phones', () => {
  const arrow = selectClass.split(/\s+/).filter(name => name.startsWith('bg-[url('));
  assert.equal(arrow.length, 1); assert.ok(arrow[0]!.endsWith(')]'));
  assert.match(selectClass, /max-md:min-h-11/);
  for (const variant of ['primary', 'outline', 'ghost', 'danger'] as const) assert.match(buttonVariants({ variant }), /max-md:min-h-11/);
});
