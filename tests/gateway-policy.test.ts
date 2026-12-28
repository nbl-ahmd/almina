import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isProductFamilyConflict, catalogMutationTags, liveSwitchFallback, readAdminBody, GatewayBodyTooLarge } from '../apps/web/src/lib/admin/gateway-policy';
import { adminBodyLimit } from '../apps/web/src/lib/admin/upload-limits';
import { orderLinePresentation } from '../apps/web/src/lib/admin/order-lines';
import { projectAdminResponse } from '../apps/web/src/lib/admin/policy';
import { legacyOrderDto } from '../apps/api/src/modules/orders/legacy-dto';

test('oversized declared uploads are refused without reading and chunked bodies are cancelled at the gateway limit', async () => {
  await assert.rejects(readAdminBody(new Request('http://local.invalid', { method: 'POST', headers: { 'content-length': String(adminBodyLimit + 1) } })), GatewayBodyTooLarge);
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(adminBodyLimit)); controller.enqueue(new Uint8Array(1)); },
    cancel() { cancelled = true; },
  });
  const request = new Request('http://local.invalid', { method: 'POST', body: stream, duplex: 'half' } as RequestInit);
  await assert.rejects(readAdminBody(request), GatewayBodyTooLarge);
  assert.equal(cancelled, true);
  assert.equal((await readAdminBody(new Request('http://local.invalid', { method: 'POST', body: 'small input' })))?.toString(), 'small input');
});
test('only reviewed successful mutation destinations affect presentation cache tags', () => {
  const id = 'a'.repeat(24);
  for (const path of ['category', `category/${id}`, `category/disable/${id}`, 'recovery/commit', 'batch']) {
    assert.deepEqual(catalogMutationTags('POST', path), ['catalog:categories', 'catalog:products']);
  }
  assert.deepEqual(catalogMutationTags('DELETE', `banners/${id}`), ['catalog:banners']);
  for (const path of ['products', `products/${id}`, `products/publish/${id}`, `products/live/${id}`]) assert.deepEqual(catalogMutationTags('PUT', path), ['catalog:products']);
  for (const path of ['orders', 'auth/login', 'products/../orders', 'category/../orders', 'banners/invalid']) assert.deepEqual(catalogMutationTags('PUT', path), []);
  assert.deepEqual(catalogMutationTags('GET', 'category'), []);
});
test('sale order presentation uses its recorded charged unit price and preserves unknown historical totals', () => {
  const line = { quantity: 2, _id: { price: 25, sale: true, salePrice: 20 }, lineTotalMinor: 4000 };
  const shown = orderLinePresentation(line, true);
  assert.equal(shown.displayedUnitPrice, '20.00'); assert.equal(shown.recordedLineTotal, '40.00');
  assert.equal(line._id.price, 25); assert.equal(line.lineTotalMinor, 4000);
  assert.equal(orderLinePresentation(line, false).recordedLineTotal, null);
  assert.equal(orderLinePresentation({ _id: { price: null } }, false).displayedUnitPrice, null);
});

test('family error forwarding is scoped to reviewed product writes and never accepts upstream text',()=>{
  const body={code:'PRODUCT_FAMILY_CONFLICT',message:'Untrusted upstream detail'};
  assert.equal(isProductFamilyConflict('products','POST',409,body),true);
  assert.equal(isProductFamilyConflict('products/'+ 'a'.repeat(24),'PUT',409,body),true);
  for(const path of ['orders','auth/login','products/invalid','products/publish/'+ 'a'.repeat(24)]) assert.equal(isProductFamilyConflict(path,'PUT',409,body),false);
  assert.equal(isProductFamilyConflict('products','GET',409,body),false);
  assert.equal(isProductFamilyConflict('products','PUT',500,body),false);
  for(const value of [null,'PRODUCT_FAMILY_CONFLICT',{error:'PRODUCT_FAMILY_CONFLICT'},{code:'INTERNAL_ERROR'}]) assert.equal(isProductFamilyConflict('products','PUT',409,value),false);
});

test('staff screens receive the card payment summary that fulfilment depends on', () => {
  const id = 'a'.repeat(24);
  const order = legacyOrderDto({ _id: id, status: 'pending', customer: { payment: 'stripe' }, cartItems: [],
    payment: { provider: 'stripe', testMode: false, state: 'paid', paymentIntentId: 'pi_synthetic', refundIssue: 'Review failed refund in Stripe' } });
  const expected = { provider: 'stripe', testMode: false, state: 'paid', reference: 'pi_synthetic', refundIssue: 'Review failed refund in Stripe' };
  for (const [path, body] of [[`orders/${id}`, order], ['orders', [order]]] as const) {
    const projected = [projectAdminResponse(path, body)].flat()[0] as { payment: unknown; customer: { payment: unknown } };
    assert.deepEqual(projected.payment, expected);
    assert.equal(projected.customer.payment, 'stripe');
  }
  // Anything that is not exactly that summary stays filtered, so the screen cannot treat it as paid.
  assert.deepEqual(projectAdminResponse(`orders/${id}`, { payment: { ...expected, sessionId: 'private' } }), { payment: {} });
  assert.deepEqual(projectAdminResponse(`orders/${id}`, { state: 'private', provider: 'private', reference: 'private' }), {});
});

test('owner-only areas close to office administrators only once owners are designated', async () => {
  const { canAccessAdminRoute, canVisit } = await import('../apps/web/src/lib/admin/policy');
  const office = { id: 'a'.repeat(24), username: 'office', name: 'Office', role: 'admin' as const, cities: [] as string[] };
  const ownerPaths: [string, string][] = [['GET', 'auth/branches'], ['POST', 'auth/signup'], ['PUT', 'auth/users/' + 'b'.repeat(24) + '/password'], ['DELETE', 'auth/users/' + 'b'.repeat(24)], ['PUT', 'store/status'],
    ['GET', 'operations'], ['GET', 'tax-issuers'], ['POST', 'whatsapp/text'], ['PUT', 'auth/order-routing'], ['POST', 'auth/delivery-settings']];
  for (const [method, path] of ownerPaths) {
    assert.equal(canAccessAdminRoute(office, method, path), true, `${method} ${path} unchanged while no owner exists`);
    assert.equal(canAccessAdminRoute({ ...office, owner: true }, method, path), true, `${method} ${path} for an owner`);
    assert.equal(canAccessAdminRoute({ ...office, owner: false }, method, path), false, `${method} ${path} closed to office staff`);
  }
  for (const [method, path] of [['PUT', 'products/' + 'c'.repeat(24)], ['GET', 'orders'], ['POST', 'banners'], ['GET', 'category']] as [string, string][])
    assert.equal(canAccessAdminRoute({ ...office, owner: false }, method, path), true, `${method} ${path} stays with office staff`);
  for (const section of ['users', 'branches', 'delivery-zones', 'operations', 'settings', 'whatsapp', 'marketing', 'activity', 'customers']) assert.equal(canVisit('admin', section, undefined, false), false, section);
  for (const section of ['dashboard', 'products', 'categories', 'banners', 'orders', 'growth', 'batch']) assert.equal(canVisit('admin', section, undefined, false), true, section);
  assert.equal(canVisit('admin', 'settings'), true);
  // The activity page shows administrators the owner setup steps until an owner is named; store logins never see it.
  assert.equal(canVisit('admin', 'activity'), true); assert.equal(canVisit('admin', 'activity', undefined, true), true);
  assert.equal(canVisit('admin', 'activity', 'branch'), false);
  // Anyone with a personal login can change their own password, owner restrictions or not; store logins cannot.
  assert.equal(canVisit('admin', 'account', undefined, false), true); assert.equal(canVisit('user', 'account'), true); assert.equal(canVisit('user', 'account', 'branch'), false);
  assert.equal(canAccessAdminRoute({ ...office, owner: false }, 'POST', 'auth/password'), true);
});

test('the owner activity page reaches the commerce API with or without its default query string', async () => {
  const { usesCommerceApi, upstreamQuery } = await import('../apps/web/src/lib/admin/policy');
  // Reading the log with no filters still sends days and limit, and used to be routed to the retained API as a missing page.
  const query = upstreamQuery('activity', new URLSearchParams());
  assert.match(query, /days=7/);
  for (const path of ['activity', 'activity?' + query, 'search', 'search/suggest', 'tax-issuers', 'review-requests']) assert.equal(usesCommerceApi(path), true, path);
  for (const path of ['orders', 'orders?status=pending', 'products/search', 'auth/users']) assert.equal(usesCommerceApi(path), false, path);
});

test('the activity page is read out of the API envelope, and a bare page is refused', () => {
  const page = { items: [], people: [], next: null, days: 7 };
  assert.deepEqual(projectAdminResponse('activity', { data: page, requestId: '3d40d35e-310b-4e13-bbfc-32d15b1e0ce9' }), page);
  assert.throws(() => projectAdminResponse('activity', page));
});

test('staff screens receive the separate WhatsApp number of an order', () => {
  const customer = { mobile: '+971501234567', whatsapp: '+447911123456' };
  const id = 'a'.repeat(24);
  for (const [path, body] of [['orders', [{ customer }]], [`orders/${id}`, { customer }]] as const) {
    const projected = [projectAdminResponse(path, body)].flat()[0] as { customer: unknown };
    assert.deepEqual(projected.customer, customer);
  }
});

test('before the API knows the chosen-state switch, the website uses the request that sets a state and never the one that flips', async () => {
  const id = 'a'.repeat(24), sent: { path: string; method: unknown; body: unknown }[] = [];
  const api = (results: object[], status = 200) => async (path: string, init: RequestInit) => { sent.push({ path, method: init.method, body: JSON.parse(String(init.body)) }); return Response.json({ results }, { status }); };
  const ask = async (send: ReturnType<typeof api>, live: unknown, method = 'PUT', path = `products/live/${id}`) => {
    const answer = await liveSwitchFallback(send, method, path, Buffer.from(JSON.stringify({ live }))); return answer && [answer.status, await answer.json()];
  };
  assert.deepEqual(await ask(api([{ id, ok: true, changed: true }]), false), [200, { id, live: false, changed: true }]);
  assert.deepEqual(await ask(api([{ id, ok: true, changed: false }]), true), [200, { id, live: true, changed: false }]);
  assert.deepEqual(sent, [false, true].map(live => ({ path: 'products/visibility', method: 'POST', body: { ids: [id], live } })));
  assert.deepEqual(await ask(api([{ id, ok: false, changed: false, reason: 'Needs a complete name.' }]), true), [409, { code: 'CATALOG_REVIEW_REQUIRED' }]);
  assert.equal((await ask(api([{ id, ok: false, changed: false, reason: 'Product not found.' }]), true))?.[0], 404);
  assert.equal((await ask(api([], 503), false))?.[0], 503);
  sent.length = 0;
  assert.equal((await ask(api([]), 'false'))?.[0], 400);
  assert.equal(await ask(api([]), false, 'PUT', `products/publish/${id}`), null); assert.equal(await ask(api([]), false, 'POST'), null);
  assert.deepEqual(sent, []);
});
