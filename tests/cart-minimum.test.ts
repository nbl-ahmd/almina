import assert from 'node:assert/strict';
import test from 'node:test';
import { minimumShortfall } from '../apps/web/src/lib/catalog/cart-minimum';

test('cart minimum: shortfall is the amount still needed, never negative', () => {
  assert.equal(minimumShortfall(6.5, 10), 3.5);
  assert.equal(minimumShortfall(10, 10), 0);
  assert.equal(minimumShortfall(25, 10), 0);
});

test('cart minimum: unknown prices or no minimum never block the cart', () => {
  assert.equal(minimumShortfall(null, 10), 0);
  assert.equal(minimumShortfall(5, undefined), 0);
  assert.equal(minimumShortfall(5, 0), 0);
});

test('cart minimum: fractional prices do not drift', () => {
  assert.equal(minimumShortfall(9.9 + 0.1, 10), 0);
  assert.equal(minimumShortfall(0.1 + 0.2, 0.3), 0);
});
