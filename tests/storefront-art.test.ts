import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const directory = new URL('../apps/web/public/design/art/', import.meta.url);
const files = readdirSync(directory).filter(name => name.endsWith('.svg'));
const component = readFileSync(new URL('../apps/web/src/components/storefront-art.tsx', import.meta.url), 'utf8');

test('every artwork name the storefront can ask for has a drawing', () => {
  const declaration = component.slice(component.indexOf('export type ArtName'));
  const names = [...declaration.slice(0, declaration.indexOf(';')).matchAll(/'([a-z-]+)'/g)].map(match => match[1]!);
  assert.ok(names.length > 0);
  for (const name of names) assert.ok(files.includes(`${name}.svg`), `${name}.svg is missing`);
  // The empty-bag scene is used directly by the empty cart. Any other file nobody asks for is dead weight.
  assert.deepEqual(files.filter(file => file !== 'empty-bag.svg' && !names.includes(file.slice(0, -4))), []);
});

test('artwork stays small, self-contained and free of scripts, inline styles and text', () => {
  for (const file of files) {
    const svg = readFileSync(new URL(file, directory), 'utf8');
    assert.ok(svg.length < 5000, `${file} is ${svg.length} bytes`);
    assert.doesNotMatch(svg, /<script|<style|<text|<image|<foreignObject|\sstyle=|\son[a-z]+=|href=/i, file);
  }
});
