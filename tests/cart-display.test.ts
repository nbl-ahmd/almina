import assert from 'node:assert/strict';
import {test} from 'node:test';
import {catalogueLineMinor,catalogueSubtotal} from '../apps/web/src/lib/catalog/cart-display';
import { savingPercent } from '../apps/web/src/lib/catalog/saving-percent';
test('catalogue estimates use integer minor-unit multiplication and preserve zero prices',()=>{
 assert.equal(catalogueLineMinor(19.99,3),5997);
 assert.equal(catalogueLineMinor(0,4),0);
 assert.equal(catalogueSubtotal([{lineTotalMinor:5997},{lineTotalMinor:0},{lineTotalMinor:1250}]),7247);
});
test('unknown or unsafe catalogue amounts never become misleading zero subtotals',()=>{
 for(const price of [null,NaN,Infinity,-1,Number.MAX_SAFE_INTEGER])assert.equal(catalogueLineMinor(price,2),null);
 for(const qty of [0,-1,1.5,Infinity])assert.equal(catalogueLineMinor(20,qty),null);
 assert.equal(catalogueSubtotal([]),null);
 assert.equal(catalogueSubtotal([{lineTotalMinor:100},{lineTotalMinor:null}]),null);
 assert.equal(catalogueSubtotal([{lineTotalMinor:Number.MAX_SAFE_INTEGER},{lineTotalMinor:1}]),null);
});

test('a saving percentage never overstates, except by the fil a whole percentage is rounded to', () => {
  assert.equal(savingPercent(124.95, 62.48), 50);
  assert.equal(savingPercent(100, 50), 50);
  assert.equal(savingPercent(100, 50.4), 49);
  assert.equal(savingPercent(281.89, 241.5), 14);
  assert.equal(savingPercent(0.7, 0.63), 10);
  assert.equal(savingPercent(100, 99.5), 0);
  assert.equal(savingPercent(100, 0.4), 99);
  assert.equal(savingPercent(100, 0), 100);
  for (let former = 50; former <= 30000; former += 37) for (let percent = 1; percent < 100; percent++) {
    const sale = Math.round(former * (100 - percent) / 100);
    if (former >= 200 && sale > 0) assert.equal(savingPercent(former / 100, sale / 100), percent);
  }
});

test('no saving is shown without a real lower price', () => {
  for (const [former, price] of [[100, 100], [100, 120], [0, 0], [null, 10], [10, null], [NaN, 1], [10, -1]] as const) assert.equal(savingPercent(former, price), 0);
});
