import test from 'node:test';
import assert from 'node:assert/strict';
import { detailErrors, detailError, normalizeCheckoutMobile } from '../apps/web/src/lib/checkout/validation';
const valid = {name:'Synthetic shopper',mobile:'+971501234567',email:'shopper@example.invalid',emirate:'Ras al-Khaimah',city:'City A',address:'Synthetic street',buildingname:'Villa 1',coordinates:{latitude:25.78,longitude:55.97}};
test('checkout detail validation follows contract constraints before advancing',()=>{
  assert.deepEqual(detailErrors(valid,'en'),{});
  const errors=detailErrors({...valid,name:'  ',mobile:'abc',email:'not an email',city:'',address:' '},'en');
  assert.deepEqual(Object.keys(errors),['name','mobile','email','city','address']);
  assert.match(errors.email!,/confirmation/);
  assert.ok(detailError('name','a'.repeat(201),'en'));
});
test('checkout errors localize and the flat and note stay optional',()=>{
  assert.deepEqual(detailErrors({...valid,flatno:'',note:''},'ar'),{});
  assert.match(detailErrors({...valid,email:''},'ar').email!,/بريد/);
  assert.notEqual(detailError('mobile','','en'),detailError('mobile','','ar'));
});

test('mobile keyboard formatting preserves a canonical phone number without accepting letters',()=>{
 assert.equal(normalizeCheckoutMobile('+971 (50) 123-4567'),'+971501234567');
 assert.equal(normalizeCheckoutMobile('٠٥٠١٢٣٤٥٦٧'),'+971501234567');
 assert.equal(detailError('mobile','+971 (50) 123-4567','en'),undefined);
 assert.ok(detailError('mobile','050ABC4567','en'));
});

test('the checkout request carries only product ids and quantities, never a price, stock or total from a cached page', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../apps/web/src/components/checkout-form.tsx', import.meta.url), 'utf8');
  const builders = (source.match(/storedCart\(\)\.map\(line\s*=>\s*\(\{[^}]*\}\)\)/g) ?? []).filter(text => text.includes('productId'));
  assert.ok(builders.length >= 1, 'the checkout form builds its items from the stored cart');
  for (const builder of builders) assert.match(builder, /^storedCart\(\)\.map\(line\s*=>\s*\(\{\s*productId:\s*line\.id,\s*quantity:\s*line\.quantity\s*\}\)\)$/, 'only productId and quantity are sent');
});
