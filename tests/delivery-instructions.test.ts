import assert from 'node:assert/strict';
import test from 'node:test';
import { noteWithInstructions, offeredInstructions, splitInstructions } from '../apps/web/src/lib/delivery-instructions.js';

test('choices are written before the typed note and read back unchanged', () => {
  const offered = offeredInstructions({ paidOnline: true, hasPin: true });
  const note = noteWithInstructions(' Blue gate ', ['door', 'bell'], offered);
  assert.equal(note, 'Do not ring the bell | Leave at the door | Blue gate');
  assert.deepEqual(splitInstructions(note), { note: 'Blue gate', picked: ['bell', 'door'] });
  assert.deepEqual(splitInstructions(noteWithInstructions('', ['call'], offered)), { note: '', picked: ['call'] });
  assert.deepEqual(splitInstructions('Leave at the door please'), { note: 'Leave at the door please', picked: [] });
  assert.equal(noteWithInstructions('x'.repeat(1000), ['bell'], offered).length, 1000);
});
test('cash is never left at the door, and staff can call when there is no pin', () => {
  const offered = offeredInstructions({ paidOnline: false, hasPin: false });
  assert.equal(noteWithInstructions('', ['bell', 'call', 'door'], offered), 'Do not ring the bell');
});
