import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogCreationInput } from '../apps/api/src/modules/catalog/creation';
import { inventoryInput } from '../apps/api/src/modules/inventory/adjustments';

const product = { name: 'Synthetic item', brand: 'Brand', category: 'a'.repeat(24), barcode: '', price: '94.45', stock: '5' };
const rejected = (input: Record<string, unknown>) => { try { catalogCreationInput({ ...product, ...input }); } catch (error) { return error as { status: number; fields: string[] }; } throw new Error('accepted'); };

test('a rejected new product says which entries to correct, never their values', () => {
  assert.deepEqual(rejected({ gtin: '1234567890123' }).fields, ['gtin']);
  assert.deepEqual(rejected({ summary: 'x'.repeat(301) }).fields, ['summary']);
  assert.deepEqual(rejected({ price: '94.456' }).fields, ['price']);
  assert.deepEqual(rejected({ sale: 'true', salePrice: '99.00' }).fields, ['salePrice']);
  assert.deepEqual(rejected({ unexpected: 'x' }).fields, ['unexpected']);
  assert.equal(rejected({ gtin: '1234567890123' }).status, 400);
  assert.doesNotThrow(() => catalogCreationInput({ ...product, salePrice: '68.25', sale: 'true' }));
});
test('a rejected product edit names the entry too', () => {
  try { inventoryInput({ summary: 'x'.repeat(301) }); assert.fail('accepted'); } catch (error) { assert.deepEqual((error as { fields: string[] }).fields, ['summary']); }
});
