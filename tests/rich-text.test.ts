import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRichText, richTextToPlain } from '@almina/contracts/rich-text';
import { toggleBold, toggleLines } from '../apps/web/src/lib/admin/rich-text-edit';

test('older plain descriptions keep their paragraphs, bullets and section headings', () => {
  const blocks = parseRichText('Key benefits\n• Fast relief\n• Gentle\n\nTake with water.\nDo not exceed the dose.\n\n- one\n* two');
  assert.deepEqual(blocks.map(block => block.type), ['heading', 'list', 'paragraph', 'list']);
  assert.equal(blocks[1]!.type === 'list' && blocks[1]!.items.length, 2);
  assert.equal(blocks[2]!.type === 'paragraph' && blocks[2]!.lines.length, 2);
});

test('marks make bold text, headings and numbered lists', () => {
  const blocks = parseRichText('## Uses\n\nTake **one tablet** daily.\n\n1. Morning\n2. Night');
  assert.deepEqual(blocks[0], { type: 'heading', level: 3, text: [{ bold: false, text: 'Uses' }] });
  assert.deepEqual(blocks[1]!.type === 'paragraph' && blocks[1]!.lines[0], [{ bold: false, text: 'Take ' }, { bold: true, text: 'one tablet' }, { bold: false, text: ' daily.' }]);
  assert.equal(blocks[2]!.type === 'list' && blocks[2]!.ordered, true);
});

test('ordinary pharmacy text with symbols stays literal', () => {
  for (const text of ['#1 selling brand', '*Terms apply. *Other conditions', 'Take 2 * 5mg tablets', 'a ** b ** c', '5*3=15 and 2**3']) {
    assert.equal(richTextToPlain(text), text, text);
  }
});

test('typed markup is data, never structure', () => {
  const blocks = parseRichText('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
  assert.equal(blocks.every(block => block.type === 'paragraph'), true);
  assert.equal(richTextToPlain('<b>x</b>'), '<b>x</b>');
});

test('plain text drops every mark and keeps the structure readable', () => {
  assert.equal(richTextToPlain('## Uses\n\nTake **one** tablet.\n\n- a\n- b\n\n1. x\n2. y'), 'Uses\n\nTake one tablet.\n\n• a\n• b\n\n1. x\n2. y');
  assert.equal(richTextToPlain('').length, 0);
  assert.equal(richTextToPlain('windows\r\nline\r\n\r\nnext'), 'windows\nline\n\nnext');
});

test('a long unmatched run of asterisks is read quickly', () => {
  const started = Date.now();
  parseRichText('**' + 'a '.repeat(2500) + '*'.repeat(500));
  assert.ok(Date.now() - started < 200);
});

test('bold button wraps, unwraps and tolerates an empty selection', () => {
  assert.deepEqual(toggleBold('Take one', 5, 8), { value: 'Take **one**', start: 7, end: 10 });
  assert.deepEqual(toggleBold('Take **one**', 7, 10), { value: 'Take one', start: 5, end: 8 });
  assert.deepEqual(toggleBold('Take ', 5, 5), { value: 'Take ****', start: 7, end: 7 });
});

test('line buttons add and remove prefixes on every selected line', () => {
  const lines = 'one\ntwo\n\nthree';
  assert.equal(toggleLines(lines, 0, lines.length, 'bullet').value, '- one\n- two\n\n- three');
  assert.equal(toggleLines(lines, 0, lines.length, 'number').value, '1. one\n2. two\n\n3. three');
  assert.equal(toggleLines('- one\n- two', 0, 11, 'bullet').value, 'one\ntwo');
  assert.equal(toggleLines('- one', 0, 5, 'number').value, '1. one');
  assert.equal(toggleLines('Uses', 2, 2, 'heading').value, '## Uses');
});

test('unmarked section lines in imported descriptions become headings, even straight after a paragraph', () => {
  const blocks = parseRichText('A moisturising cream.\nProduct Details\n\n• Size: 30ml\nHow to Use:\n• Apply daily.\nKeep the details handy.');
  assert.deepEqual(blocks.map(block => block.type), ['paragraph', 'heading', 'list', 'heading', 'list', 'paragraph']);
  assert.equal(richTextToPlain('How to Use:\nApply daily.'), 'How to Use\n\nApply daily.');
});
test('questions are recognised only under a questions heading, and a closing note is not part of an answer', () => {
  const blocks = parseRichText('Frequently Asked Questions\nWhen do I apply it?\nAfter toning.\nIs it for daily use?\nYes.\nNote: External use only.');
  assert.deepEqual(blocks.map(block => block.type === 'heading' ? `h${block.level}` : block.type), ['h3', 'h4', 'paragraph', 'h4', 'paragraph', 'paragraph']);
  assert.deepEqual(parseRichText('Dry skin?\nTry this cream.').map(block => block.type), ['paragraph']);
});
