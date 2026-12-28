import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vatReceiptSchema } from '../packages/contracts/src/vat-receipt';
import { customerOrderEmail, customerCancellationEmail, customerUpdateEmail, staffOrderEmail, emailOrder, emailImage, productImages } from '../apps/api/src/modules/notifications/order-email-html';
import { staffOrderMessage } from '../apps/api/src/modules/notifications/staff-email';
import { applicationEmailRequest } from '../apps/api/src/modules/notifications/provider';

const order = {
  orderId: 'OD7001', createdAt: new Date('2026-11-23T16:51:47Z'),
  customer: { name: 'Sara <b>Ali</b>', mobile: '0501234567', email: 'sara@example.com', city: 'Al Ghubb', address: 'Al Ghubb, RAK', flatno: '12', buildingname: 'Sea View', note: 'Call "at" gate', maplink: 'https://www.google.com/maps/search/?api=1&query=25.8,55.9' },
  lines: [{ productId: 'p1', name: 'CeraVe <script>x</script> 473 ml', quantity: 2 }, { productId: 'p2', name: 'Soap', quantity: 1 }],
  totals: { subtotalMinor: 25000, discountMinor: 0, taxMinor: 1190, deliveryFeeMinor: 0, totalMinor: 25000,
    lines: [{ productId: 'p1', unitPriceMinor: 9975, lineTotalMinor: 19950 }, { productId: 'p2', unitPriceMinor: 3045, salePriceMinor: 2500, lineTotalMinor: 2500 }] },
};
const images = new Map([['p1', 'https://res.cloudinary.com/demo/image/upload/v1/a.jpg']]);

test('the customer confirmation lists photos, prices and totals, escapes content and never contains phone or e-mail', () => {
  const mail = customerOrderEmail(emailOrder(order, images), { origin: 'https://alminapharmacy.com', supportEmail: 'info@alminapharmacy.com' });
  assert.equal(mail.subject, 'We received your Al Mina order OD7001');
  for (const expected of ['OD7001', '&times; AED 99.75', 'AED 199.50', '&times; AED 25.00', 'Total', 'AED 250.00', 'Free', 'Cash on delivery', 'https://alminapharmacy.com/logo.png', 'res.cloudinary.com/demo/image/upload/v1/a.jpg']) assert.ok(mail.html.includes(expected), expected);
  assert.ok(!mail.html.includes('<script>') && !mail.html.includes('<b>Ali'));
  for (const secret of ['0501234567', 'sara@example.com']) assert.ok(!mail.html.includes(secret) && !mail.text.includes(secret));
  assert.match(mail.text, /2 x CeraVe/);
});

test('the staff alert adds customer, address, photos and totals, marks reminders, and still leaves out phone and e-mail', () => {
  const view = emailOrder(order, images);
  const mail = staffOrderEmail(view, { adminOrigin: 'https://admin.example.com', storefrontOrigin: 'https://alminapharmacy.com' });
  for (const expected of ['New order', 'OD7001', 'Sea View', 'Open location in Maps', 'https://admin.example.com/admin/orders?status=pending', 'Items (3)', 'AED 250.00']) assert.ok(mail.html.includes(expected), expected);
  for (const secret of ['0501234567', 'sara@example.com']) assert.ok(!mail.html.includes(secret) && !mail.text.includes(secret));
  assert.ok(!mail.html.includes('<script>'));
  const reminder = staffOrderEmail(view, { adminOrigin: 'https://admin.example.com', reminder: { stage: 2, waitingMinutes: 15 } });
  assert.ok(reminder.html.includes('Reminder 2') && reminder.html.includes('15 min'));
  // Unsafe links are dropped rather than rendered.
  const hostile = staffOrderEmail(emailOrder({ ...order, customer: { ...order.customer, maplink: 'javascript:alert(1)' } }), { adminOrigin: 'http://not-https' });
  assert.ok(!hostile.html.includes('javascript:') && !hostile.html.includes('http://not-https'));
  // An address without a usable map link tells staff to ask, in both versions of the message.
  assert.ok(hostile.html.includes('No map pin') && hostile.text.includes('No map pin'));
  assert.equal(staffOrderMessage({ ...order, orderId: 'OD7001' }, 'a@b.co').subject.startsWith('New order OD7001 · AED 250.00 · Al Ghubb'), true);
});

test('e-mail photos are resized only for the image CDN and must be https', () => {
  assert.equal(emailImage('http://res.cloudinary.com/x/image/upload/a.jpg'), undefined);
  assert.equal(emailImage('javascript:alert(1)'), undefined);
  assert.equal(emailImage('https://example.com/a.png'), 'https://example.com/a.png');
  assert.match(emailImage('https://res.cloudinary.com/x/image/upload/v1/a.webp')!, /upload\/w_240,h_240,c_pad,b_white,f_jpg,q_auto\/v1\/a\.webp$/);
});

test('rendered order content is sent as html and text instead of the hosted template', () => {
  Object.assign(process.env, { EMAIL_TRANSACTIONAL_DOMAIN: 'notify.example.invalid', EMAIL_REPLY_TO: 'support@example.invalid' });
  const request = applicationEmailRequest({ kind: 'order', to: 'c@example.invalid', eventId: 'OD7001', variables: { ORDER_ID: 'OD7001', TOTAL: 'AED 1.00' }, content: { subject: 'S', html: '<p>h</p>', text: 't' } }) as Record<string, unknown>;
  assert.equal(request.subject, 'S'); assert.equal(request.html, '<p>h</p>'); assert.equal('template' in request, false);
});

test('the confirmation links to the tax invoice only over https, in both the HTML and the text', () => {
  const url = 'https://alminapharmacy.com/receipt/0123456789abcdef01234567.' + 'A'.repeat(43);
  const mail = customerOrderEmail(emailOrder(order, images), { origin: 'https://alminapharmacy.com', receiptUrl: url });
  assert.ok(mail.html.includes(`href="${url}"`) && mail.html.includes('View your tax invoice') && mail.text.includes('Tax invoice (ready once'));
  assert.ok(mail.text.includes(url));
  const plain = customerOrderEmail(emailOrder(order, images), { origin: 'https://alminapharmacy.com', receiptUrl: 'javascript:alert(1)' });
  assert.ok(!plain.html.includes('javascript:') && !plain.html.includes('tax invoice') && !plain.text.includes('javascript:'));
  assert.ok(!customerOrderEmail(emailOrder(order, images)).html.includes('tax invoice'));
});

test('the review request is neutral, escaped, names the Google listing and carries the stop link in both versions', async () => {
  const { reviewRequestEmail } = await import('../apps/api/src/modules/notifications/order-email-html');
  const mail = reviewRequestEmail({ customerName: 'Sara <b>Ali</b>', orderId: 'OD7001', branchName: 'Al Hudeeba', googleName: 'Prime Care Pharmacy',
    reviewUrl: 'https://g.page/r/synthetic/review', stopUrl: 'https://alminapharmacy.com/unsubscribe?for=reviews&token=' + 'a'.repeat(43), origin: 'https://alminapharmacy.com' });
  assert.equal(mail.subject, 'How was your Al Mina order?');
  for (const version of [mail.html, mail.text]) {
    assert.ok(version.includes('https://g.page/r/synthetic/review'));
    assert.ok(version.includes('Al Hudeeba branch, which Google lists as Prime Care Pharmacy'));
    assert.ok(version.includes('for=reviews'));
  }
  assert.ok(!mail.html.includes('<b>Ali') && mail.html.includes('Sara'));
  // Google forbids incentives and asking only happy customers: no offer, discount, points or star rating in the request.
  assert.doesNotMatch(mail.text, /discount|voucher|points|reward|coupon|5 stars|five stars|happy with/i);
  assert.throws(() => reviewRequestEmail({ customerName: 'A', orderId: 'OD1', reviewUrl: 'javascript:alert(1)', stopUrl: 'https://alminapharmacy.com/unsubscribe?token=' + 'a'.repeat(43) }));
  assert.ok(reviewRequestEmail({ customerName: '', orderId: 'OD2', reviewUrl: 'https://g.page/r/x/review', stopUrl: 'https://alminapharmacy.com/unsubscribe?token=' + 'a'.repeat(43) }).text.includes('This is about your order OD2.'));
});

test('order lines find their photos by the product ids the catalogue keys on, and every kind of stored picture counts', async () => {
  const id = '64b64b64b64b64b64b64b64b', seen: unknown[] = [];
  const db = { collection: () => ({ find: (filter: { _id: { $in: unknown[] } }) => { seen.push(...filter._id.$in); return { toArray: async () => [{ _id: filter._id.$in[0], image: 'https://res.cloudinary.com/demo/image/upload/v1/one.jpg' }] }; } }) };
  const found = await productImages(db as never, { lines: [{ productId: id }, { productId: id }, { productId: 'not-an-id' }] });
  assert.equal(seen.length, 1); assert.equal(typeof seen[0], 'object'); assert.equal(String(seen[0]), id);
  assert.match(found.get(id) ?? '', /w_240,h_240.*one\.jpg$/);
});

test('the confirmation and dispatch emails show progress and carry order markup without personal details', () => {
  const view = emailOrder(order, images);
  const confirmation = customerOrderEmail(view, { origin: 'https://alminapharmacy.com' });
  assert.ok(confirmation.html.includes('Received') && confirmation.html.includes('On its way') && confirmation.html.includes('View your order') && confirmation.html.includes('https://alminapharmacy.com/account/orders'));
  const blocks = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(match => JSON.parse(match[1]!));
  const [placed] = blocks(confirmation.html);
  assert.equal(placed['@type'], 'Order'); assert.equal(placed.orderNumber, 'OD7001'); assert.equal(placed.price, '250.00'); assert.equal(placed.orderStatus, 'http://schema.org/OrderProcessing');
  assert.equal(placed.acceptedOffer[0].eligibleQuantity.value, 2);
  const dispatch = customerUpdateEmail(view, { kind: 'dispatch', changes: [], differenceMinor: 0, origin: 'https://alminapharmacy.com' });
  const [[transit, parcel]] = blocks(dispatch.html);
  assert.equal(transit.orderStatus, 'http://schema.org/OrderInTransit'); assert.equal(parcel['@type'], 'ParcelDelivery'); assert.equal(parcel.deliveryAddress.addressLocality, 'Al Ghubb');
  for (const mail of [confirmation, dispatch]) for (const secret of ['0501234567', 'sara@example.com', 'Sea View']) assert.ok(!mail.html.match(/ld\+json">[^]*?<\/script>/g)!.join('').includes(secret), secret);
  // A hostile product name can neither close the markup element nor reach the page unescaped.
  const hostile = customerOrderEmail(emailOrder({ ...order, lines: [{ productId: 'p1', name: '</script><img src=x onerror=1>', quantity: 1 }] }), { origin: 'https://alminapharmacy.com' });
  assert.equal((hostile.html.match(/<\/script>/g) ?? []).length, 1); assert.ok(!hostile.html.includes('<img src=x'));
});

test('the cancellation email says why in plain words, shows the pharmacy note escaped, and never leaks contact details', () => {
  const mail = customerCancellationEmail(emailOrder(order, images), { reason: 'out_of_stock', note: 'Back <b>Monday</b>', origin: 'https://alminapharmacy.com', supportEmail: 'info@alminapharmacy.com' });
  assert.equal(mail.subject, 'Your order OD7001 was cancelled');
  for (const expected of ['OD7001', 'out of stock', 'Back &lt;b&gt;Monday&lt;/b&gt;', 'You have not been charged', 'info@alminapharmacy.com']) assert.ok(mail.html.includes(expected), expected);
  assert.ok(!mail.html.includes('<b>Monday') && !mail.html.includes('<script>'));
  for (const secret of ['0501234567', 'sara@example.com']) assert.ok(!mail.html.includes(secret) && !mail.text.includes(secret));
  assert.match(mail.text, /out of stock/);
  // No reason given (older callers) and an unknown reason both leave out the "Why" section instead of inventing one.
  for (const reason of [undefined, 'something-new']) assert.ok(!customerCancellationEmail(emailOrder(order, images), reason ? { reason } : {}).html.includes('>Why<'));
});

test('a payload from before the invoice fields still parses, so web and API can deploy apart', () => {
  const older = { orderId: 'OD1', placedAt: null, dispatchedAt: null, taxInvoiceNumber: '12345', issuer: { legalName: 'Synthetic LLC', address: 'Unit 1, Synthetic Street', trn: '100000000000001' },
    customer: { name: 'S', address: 'A' }, vatMode: 'inclusive', paymentMethod: null, lines: [{ name: 'x', quantity: 1, taxRateBps: 500, netMinor: 95, taxMinor: 5, grossMinor: 100 }],
    netMinor: 95, taxMinor: 5, deliveryFeeMinor: 0, totalMinor: 100, currency: 'AED' };
  assert.equal(vatReceiptSchema.safeParse(older).success, true);
});
