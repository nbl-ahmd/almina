import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ObjectId } from 'mongodb';
import { adjustQuote, quoteDtoSchema, storeAccountRouteAllowed, type Quote } from '@almina/contracts';
import { orderFulfilment } from '../apps/api/src/modules/orders/adjustment.js';
import { effectiveOrder } from '../apps/api/src/modules/orders/effective.js';
import { legacyOrderDto } from '../apps/api/src/modules/orders/legacy-dto.js';
import { lookupPolicy } from '../apps/api/src/modules/auth/retained-policy.js';
import { updateType, orderUpdateMessage, sendOrderEmail } from '../apps/api/src/modules/notifications/email.js';
import { customerUpdateEmail, emailOrder } from '../apps/api/src/modules/notifications/order-email-html.js';
import { canAccessAdminRoute, projectAdminResponse } from '../apps/web/src/lib/admin/policy.js';

const id = 'a'.repeat(24), other = 'b'.repeat(24);
type Line = Quote['lines'][number];
const line = (productId: string, extra: Partial<Line> = {}): Line => ({ productId, sku: 'S', barcode: '1', name: 'Synthetic ' + productId[0], quantity: 3,
  unitPriceMinor: 1000, salePriceMinor: null, discountMinor: 0, taxRateBps: 500, taxMinor: 143, lineTotalMinor: 3000, ...extra });
const quote = (lines: Line[], extra: Partial<Quote> = {}): Quote => quoteDtoSchema.parse({ currency: 'AED', policyVersion: 'test', vatMode: 'inclusive', lines,
  subtotalMinor: lines.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0), discountMinor: lines.reduce((sum, item) => sum + item.discountMinor, 0),
  taxMinor: lines.reduce((sum, item) => sum + item.taxMinor, 0), deliveryFeeMinor: 500, minimumOrderMinor: 0,
  totalMinor: lines.reduce((sum, item) => sum + item.lineTotalMinor, 0) + 500, ...extra });

test('supplied amounts keep the checkout rules: unit price, VAT inside the charge, same delivery fee', () => {
  const ordered = quote([line(id), line(other)]);
  const supplied = adjustQuote(ordered, new Map([[id, 1]]));
  assert.deepEqual(supplied.lines.map(item => [item.quantity, item.lineTotalMinor, item.taxMinor]), [[1, 1000, 48], [3, 3000, 143]]);
  assert.equal(supplied.deliveryFeeMinor, 500); assert.equal(supplied.totalMinor, 4500); assert.equal(supplied.taxMinor, 191);
  assert.deepEqual(quoteDtoSchema.parse(supplied), supplied);
  assert.deepEqual(adjustQuote(ordered, new Map()), ordered);
  assert.deepEqual(adjustQuote(ordered, new Map([[other, 0]])).lines.map(item => item.productId), [id]);
});

test('exclusive VAT is added to the supplied units only', () => {
  const ordered = quote([line(id, { quantity: 2, taxMinor: 100, lineTotalMinor: 2100 })], { vatMode: 'exclusive' });
  const supplied = adjustQuote(ordered, new Map([[id, 1]]));
  assert.equal(supplied.lines[0]!.taxMinor, 50); assert.equal(supplied.lines[0]!.lineTotalMinor, 1050); assert.equal(supplied.totalMinor, 1550);
});

test('coupons shrink in proportion, rounded in the customer’s favour; reward vouchers stay whole', () => {
  // 3000 less a 100 coupon and a 50 voucher; one of three units keeps a third of the coupon and the whole voucher.
  const ordered = quote([line(id, { discountMinor: 150, couponDiscountMinor: 100, voucherDiscountMinor: 50, lineTotalMinor: 2850, taxMinor: 136 })],
    { coupon: { code: 'SAVE', discountMinor: 100 }, voucher: { code: 'AM-' + 'A'.repeat(24), discountMinor: 50 } });
  const supplied = adjustQuote(ordered, new Map([[id, 1]]));
  assert.equal(supplied.lines[0]!.couponDiscountMinor, 34); assert.equal(supplied.lines[0]!.voucherDiscountMinor, 50);
  assert.equal(supplied.lines[0]!.lineTotalMinor, 916); assert.equal(supplied.coupon!.discountMinor, 34); assert.equal(supplied.voucher!.discountMinor, 50);
  assert.ok(ordered.totalMinor - supplied.totalMinor >= 0);
});

test('a voucher moves to the remaining items and never exceeds what they cost', () => {
  const code = 'AM-' + 'A'.repeat(24), voucher = { code, discountMinor: 2000 };
  const removedLine = quote([line(id, { quantity: 1, discountMinor: 2000, voucherDiscountMinor: 2000, lineTotalMinor: 0, taxMinor: 0, unitPriceMinor: 2000 }),
    line(other, { quantity: 1, voucherDiscountMinor: 0, unitPriceMinor: 5000, lineTotalMinor: 5000, taxMinor: 238 })], { voucher });
  const moved = adjustQuote(removedLine, new Map([[id, 0]]));
  assert.equal(moved.lines[0]!.voucherDiscountMinor, 2000); assert.equal(moved.totalMinor, 3500);
  const small = adjustQuote(removedLine, new Map([[other, 0]]));
  assert.equal(small.voucher!.discountMinor, 2000); assert.equal(small.totalMinor, 500);
  assert.equal(adjustQuote(quote([line(id, { quantity: 2, discountMinor: 1500, voucherDiscountMinor: 1500, lineTotalMinor: 500, taxMinor: 24 })],
    { voucher: { code, discountMinor: 1500 } }), new Map([[id, 1]])).totalMinor, 500);
});

test('each message about an order has its own provider event id, and the plain text says what changed', async () => {
  process.env.EMAIL_PROVIDER = 'resend';
  try {
    const totals = quote([line(id)]), supplied = adjustQuote(totals, new Map([[id, 1]]));
    const order = { orderId: 'OD1', customer: { name: 'Synthetic', email: 'synthetic@example.invalid' }, lines: totals.lines, totals,
      adjustment: { revision: 2, totals: supplied, refundMinor: 2000 } };
    const sent: { eventId: string; variables?: Record<string, unknown> }[] = [];
    const send = (async (_db: unknown, message: { eventId: string; variables?: Record<string, unknown> }) => { sent.push(message); }) as never;
    for (const job of [{ type: 'confirmation' }, { type: 'adjustment', revision: 1 }, { type: 'adjustment', revision: 2 }, { type: 'dispatch' }, { type: 'cancellation' }]) await sendOrderEmail({} as never, order, undefined, job, send);
    assert.deepEqual(sent.map(message => message.eventId), ['OD1', 'OD1:adjusted:1', 'OD1:adjusted:2', 'OD1:dispatched', 'OD1:cancelled']);
    assert.equal(sent[0]!.variables!.TOTAL, 'AED 15.00');
    const plain = orderUpdateMessage(order, { type: 'adjustment', revision: 2 }, 'shop@example.invalid').text!;
    assert.match(plain, /3 ordered, 1 to be sent/); assert.match(plain, /Please have AED 15\.00 ready/);
  } finally { delete process.env.EMAIL_PROVIDER; }
});

test('quantities cannot go up, below zero, or all to zero', () => {
  const ordered = quote([line(id)]);
  for (const quantity of [4, -1, 1.5, 0]) assert.throws(() => adjustQuote(ordered, new Map([[id, quantity]])), RangeError);
});

test('the original order is kept and everything downstream reads the supplied one', () => {
  const totals = quote([line(id)]), supplied = adjustQuote(totals, new Map([[id, 1]]));
  const order = { _id: new ObjectId(), orderId: 'OD1', schemaVersion: 2, status: 'pending', lines: totals.lines, totals,
    customer: { name: 'Synthetic', totalAmount: 35, totalSalePrice: 30 }, cartItems: [], adjustment: { revision: 1, totals: supplied, refundMinor: 2000, reason: 'Shelf count', at: new Date() },
    payment: { provider: 'stripe', testMode: false, state: 'paid' } };
  const read = effectiveOrder(order);
  assert.equal(read.totals.totalMinor, 1500); assert.equal(read.customer.totalAmount, 15); assert.equal(order.totals.totalMinor, 3500);
  assert.equal(legacyOrderDto(order).cartItems[0].quantity, 1); assert.equal('adjustment' in legacyOrderDto(order), false);
  assert.equal(emailOrder(order).totalMinor, 1500);

  // Staff screens must receive both sides and the refund through the gateway allowlist.
  const fulfilment = orderFulfilment(order)!;
  assert.deepEqual(fulfilment.refund, { amountMinor: 2000, state: 'on_dispatch' }); assert.equal(fulfilment.adjustable, true);
  const seen = projectAdminResponse('orders/' + id, { ...legacyOrderDto(order), fulfilment }) as { fulfilment: unknown };
  assert.deepEqual(seen.fulfilment, fulfilment);
  assert.equal((projectAdminResponse('orders/' + id, { fulfilment: { ...fulfilment, secret: 'x' } }) as { fulfilment?: unknown }).fulfilment, undefined);

  const email = customerUpdateEmail(emailOrder(order), { kind: 'adjustment', changes: [{ name: 'Synthetic a', ordered: 3, supplied: 1 }], differenceMinor: 2000 });
  assert.match(email.subject, /updated/); assert.match(email.text, /3 ordered, 1 to be sent/); assert.match(email.text, /AED 20\.00/); assert.match(email.html, /refunded to your card/);
});

test('later news is never mistaken for a second confirmation', () => {
  assert.equal(updateType({ type: 'confirmation' }), null); assert.equal(updateType({ type: 'cancellation' }), 'cancellation'); assert.equal(updateType({ type: 'dispatch' }), 'dispatch');
  const order = { orderId: 'OD1', customer: { email: 'synthetic@example.invalid' } };
  const adjusted = orderUpdateMessage(order, { type: 'adjustment', revision: 2 }, 'shop@example.invalid'), sent = orderUpdateMessage(order, { type: 'dispatch' }, 'shop@example.invalid');
  assert.match(adjusted.messageId!, /adjusted-2/); assert.match(sent.messageId!, /dispatched/); assert.notEqual(adjusted.subject, sent.subject);
});

test('pharmacists, including branch logins, may adjust; signed-out visitors may not', () => {
  const path = `/api/orders/${id}/adjust`;
  assert.equal(lookupPolicy('POST', path)?.policy, 'orders'); assert.equal(storeAccountRouteAllowed('POST', path), true);
  assert.equal(canAccessAdminRoute({ role: 'user' } as never, 'POST', `orders/${id}/adjust`), true);
  assert.equal(canAccessAdminRoute({ role: 'user' } as never, 'PUT', `orders/${id}/adjust`), false);
});

test('a card refund must be typed out before quantities are lowered, and dispatch names the refund', async () => {
  const { reductionConfirmation, dispatchConfirmation } = await import('../apps/web/src/lib/admin/supply-copy');
  const change = { changes: [{ name: 'Synthetic cream', from: 2, to: 1 }], totalMinor: 2000, offMinor: 1050 };
  const card = reductionConfirmation({ ...change, card: true });
  assert.ok(card.typed && card.typed.matches(' 10.50 ') && !card.typed.matches('') && !card.typed.matches('10') && !card.typed.matches('20.00'));
  assert.match(card.message, /2 → 1[\s\S]*AED 10\.50 will be refunded[\s\S]*cannot be undone/);
  // Cash on delivery sends nothing back, so it is a plain confirmation.
  const cash = reductionConfirmation({ ...change, card: false });
  assert.equal(cash.typed, undefined); assert.match(cash.message, /Collect AED 20\.00 on delivery/);
  assert.equal(dispatchConfirmation({ amountMinor: 1050, state: 'on_dispatch' }).label, 'Dispatch and refund AED 10.50');
  assert.equal(dispatchConfirmation(undefined).label, 'Dispatch order');
  assert.equal(dispatchConfirmation({ amountMinor: 1050, state: 'sent' }).label, 'Dispatch order');
});
