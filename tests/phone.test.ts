import assert from 'node:assert/strict';
import test from 'node:test';
import { ObjectId } from 'mongodb';
import { composePhone, describePhone, formatPhone, parsePhone, phoneCountries, phoneSearchVariants, splitPhone } from '../packages/contracts/src/phone';
import { checkoutInputSchema, customerInputSchema, deliveryDetailsMissing, quoteInputSchema, orderDetailDtoSchema } from '@almina/contracts';
import { orderDetailDto } from '../apps/api/src/modules/orders/dto';
import { orderSearchFilters } from '../apps/api/src/modules/orders/compatibility-reads';
import { detailError, detailErrors, normalizeContactNumbers } from '../apps/web/src/lib/checkout/validation';

// Every number here is synthetic.
test('UAE forms all become one international number', () => {
  for (const raw of ['0501234567', '501234567', '050 123 4567', '(050) 123-4567', '971501234567', '+971501234567', '00971501234567', '+971 050 123 4567', '٠٥٠١٢٣٤٥٦٧', '۰۵۰۱۲۳۴۵۶۷', '\u200e+971\u00a050\u00a0123\u00a04567\u200f'])
    assert.equal(parsePhone(raw), '+971501234567', JSON.stringify(raw));
  assert.equal(parsePhone('04 123 4567'), '+97141234567');
});
test('a number that does not say which country it is from, or is incomplete, is rejected', () => {
  // A foreign number typed without its code used to be accepted, and staff could not tell what it was.
  for (const raw of ['', '9876543210', '919876543210', '12345678', '050123456', '05012345678', '+97150123456', '+9715012345678', '+91 98765', '+0501234567', '050123456a', '++971501234567', '+1234567'])
    assert.equal(parsePhone(raw), null, raw);
});
test('other countries are checked against their own lengths, unlisted codes against E.164', () => {
  assert.equal(parsePhone('+91 98765 43210'), '+919876543210');
  assert.equal(parsePhone('0044 07911 123456'), '+447911123456');
  assert.equal(parsePhone('+39 06 1234 5678'), '+390612345678');
  assert.equal(parsePhone('+372 5123 4567'), '+37251234567');
  assert.equal(new Set(phoneCountries.map(item => item.dial)).size, phoneCountries.length);
});
test('the picker joins the chosen country and splits a stored number back', () => {
  assert.equal(composePhone('AE', '050 123 4567'), '+971501234567');
  assert.equal(composePhone('IN', '98765 43210'), '+919876543210');
  assert.equal(composePhone('AE', '+91 98765 43210'), '+919876543210');
  assert.equal(composePhone('AE', ''), '');
  assert.equal(parsePhone(composePhone('IN', '98765')), null);
  assert.equal(parsePhone(composePhone('', '9876543210')), null);
  assert.deepEqual(splitPhone('+919876543210'), { iso: 'IN', national: '9876543210' });
  assert.deepEqual(splitPhone('0501234567'), { iso: 'AE', national: '501234567' });
  assert.deepEqual(splitPhone('+37251234567'), { iso: '', national: '+37251234567' });
  assert.deepEqual(splitPhone('9876543210'), { iso: 'AE', national: '9876543210' });
});
test('staff see the country code; an old number without one is shown as stored and never guessed', () => {
  assert.equal(formatPhone('0501234567'), '+971 50 123 4567');
  assert.equal(formatPhone('+97141234567'), '+971 4 123 4567');
  assert.equal(formatPhone('+919876543210'), '+91 987 654 3210');
  assert.deepEqual(describePhone('0501234567'), { known: true, display: '+971 50 123 4567', country: 'United Arab Emirates', tel: '+971501234567', whatsapp: '971501234567' });
  assert.deepEqual(describePhone('9876543210'), { known: false, display: '9876543210', country: null, tel: '9876543210', whatsapp: null });
});

const customer = { name: 'Synthetic', mobile: '+971501234567', email: 'synthetic@example.invalid', emirate: 'Dubai', city: 'Synthetic area', address: 'Synthetic street', payment: 'cash' as const };
const items = [{ productId: 'a'.repeat(24), quantity: 1 }];
test('quotes and new details require a real number; WhatsApp is optional and checked when given', () => {
  assert.ok(customerInputSchema.safeParse(customer).success);
  assert.ok(customerInputSchema.safeParse({ ...customer, mobile: '0501234567', whatsapp: '+919876543210' }).success);
  // The contact number is a UAE mobile: a foreign number or a landline belongs in the WhatsApp field or nowhere.
  for (const mobile of ['9876543210', '+919876543210', '+97141234567']) assert.equal(customerInputSchema.safeParse({ ...customer, mobile }).success, false, mobile);
  // Quotes and placed orders stay lenient here; the server applies the rule to new orders once it is switched on.
  assert.ok(quoteInputSchema.safeParse({ customer: { ...customer, mobile: '+919876543210' }, items }).success);
  assert.equal(customerInputSchema.safeParse({ ...customer, whatsapp: '' }).success, false);
  assert.equal(customerInputSchema.safeParse({ ...customer, whatsapp: '12345' }).success, false);
  assert.equal(detailError('mobile', '9876543210', 'en') !== undefined, true);
  assert.equal(detailErrors({ ...customer }, 'en').whatsapp, undefined);
  assert.ok(detailErrors({ ...customer, whatsapp: '' }, 'en').whatsapp);
});
test('a submission saved before this rule still loads, unchanged, so a retry keeps its fingerprint', () => {
  const saved = { customer: { ...customer, mobile: '9876543210' }, items, idempotencyKey: '00000000-0000-4000-8000-000000000000' };
  assert.equal(checkoutInputSchema.parse(saved).customer.mobile, '9876543210');
  const local = checkoutInputSchema.parse({ ...saved, customer: { ...customer, mobile: '0501234567' } }).customer;
  assert.equal(local.mobile, '0501234567');
  assert.equal(checkoutInputSchema.safeParse({ ...saved, customer: { ...customer, mobile: 'call me' } }).success, false);
});
test('the same number is not kept twice', () => {
  assert.deepEqual(normalizeContactNumbers({ mobile: '050 123 4567', whatsapp: '+971501234567' }), { mobile: '+971501234567' });
  assert.deepEqual(normalizeContactNumbers({ mobile: '0501234567', whatsapp: '+91 98765 43210' }), { mobile: '+971501234567', whatsapp: '+919876543210' });
});

const oldOrder = { _id: new ObjectId('0123456789abcdef01234567'), orderId: 'OD1', customer: { name: 'Synthetic', mobile: '0501234567', city: 'Dubai', totalAmount: 1 }, cartItems: [], dispatched: false, canceled: false };
test('old orders without a WhatsApp number read as before', () => {
  const read = orderDetailDto(oldOrder);
  assert.equal(read.customer.mobile, '0501234567');
  assert.equal('whatsapp' in read.customer, false);
  assert.equal(orderDetailDto({ ...oldOrder, customer: { ...oldOrder.customer, whatsapp: '+919876543210' } }).customer.whatsapp, '+919876543210');
  assert.ok(orderDetailDtoSchema.safeParse(read).success);
});
test('order search finds a number however it was stored', () => {
  const admin = { id: 'a'.repeat(24), role: 'admin' } as Parameters<typeof orderSearchFilters>[1];
  for (const query of ['050 123 4567', '+971 50 123 4567', '971501234567']) {
    const variants = phoneSearchVariants(query);
    for (const stored of ['+971501234567', '971501234567', '0501234567']) assert.ok(variants.includes(stored), query + ' ' + stored);
    assert.ok(JSON.stringify(orderSearchFilters({ q: query }, admin)).includes('+971501234567'));
  }
});

test('a new delivery needs a building; a pin is optional but must be inside the UAE', () => {
  const pin = { latitude: 25.2, longitude: 55.27 };
  assert.deepEqual(deliveryDetailsMissing({ buildingname: 'Villa 9', coordinates: pin }), []);
  assert.deepEqual(deliveryDetailsMissing({ buildingname: ' - ', coordinates: { latitude: 19.07, longitude: 72.87 } }), ['buildingname', 'coordinates']);
  assert.deepEqual(deliveryDetailsMissing({}), ['buildingname', 'coordinates']);
  assert.ok(detailErrors(customer, 'en').buildingname); assert.equal(detailErrors(customer, 'en').coordinates, undefined);
  assert.ok(detailErrors({ ...customer, coordinates: { latitude: 19.07, longitude: 72.87 } }, 'en').coordinates);
  assert.equal(detailErrors({ ...customer, buildingname: 'برج ١', coordinates: pin }, 'ar').buildingname, undefined);
});
