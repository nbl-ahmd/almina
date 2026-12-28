import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as react from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { storeAccountRouteAllowed } from '@almina/contracts';
import { accessPolicy, canAccessAdminRoute, canVisit, pharmacySwitchConflict, projectAdminResponse, upstreamQuery, type Identity } from '../apps/web/src/lib/admin/policy';
import { catalogMutationTags } from '../apps/web/src/lib/admin/gateway-policy';
import { catalogContentTags } from '../apps/web/src/lib/catalog/cache-policy';
import { pharmacyHref, readPharmacyQuery } from '../apps/web/src/lib/admin/pharmacy-links';
import { lookupPolicy, routePolicies } from '../apps/api/src/modules/auth/retained-policy';

const person = (role: 'admin' | 'user', branch = false): Identity => ({ id: 'a'.repeat(24), username: 'synthetic', name: 'Synthetic', role, cities: [], ...(branch ? { accountType: 'branch' as const } : {}) });
const list = 'products/pharmacy/list', change = 'products/pharmacy/availability', id = 'b'.repeat(24);

test('the pharmacy list and switch are open to pharmacy logins only, and open nothing else', () => {
  assert.equal(canVisit('user', 'products', 'branch'), true);
  for (const section of ['dashboard', 'categories', 'catalog-import', 'users', 'settings']) assert.equal(canVisit('user', section, 'branch'), false);
  for (const [method, path] of [['GET', list], ['POST', change]] as const) {
    assert.equal(canAccessAdminRoute(person('user', true), method, path), true);
    assert.equal(canAccessAdminRoute(person('user'), method, path), false, 'legacy staff stay read-only');
    assert.equal(canAccessAdminRoute(person('admin'), method, path), false, 'administrators use the full list');
    assert.equal(storeAccountRouteAllowed(method, '/api/' + path), true);
    assert.equal(lookupPolicy(method, '/api/' + path)?.policy, 'staff');
  }
  for (const [method, path] of [['GET', change], ['POST', list], ['PUT', change], ['GET', 'products/catalogue'], ['PUT', `products/publish/${id}`], ['PUT', `products/live/${id}`], ['POST', 'products/visibility'], ['PUT', `products/${id}`], ['DELETE', `products/${id}`],
    ['POST', 'products'], ['GET', 'products'], ['GET', `products/${id}`], ['POST', 'products/pharmacy/availability/extra'], ['GET', 'category'], ['POST', 'catalog-import/preview']] as const) {
    assert.equal(canAccessAdminRoute(person('user', true), method, path), false, `${method} ${path}`);
    assert.equal(storeAccountRouteAllowed(method, '/api/' + path), false, `${method} ${path}`);
  }
  assert.equal(accessPolicy('DELETE', change), undefined);
});

test('an older API has no such address, and the page then says it is being set up', async () => {
  // No other route may match: a match such as /products/:id would answer 400 or 403 instead of "not found".
  const others = routePolicies.filter(([, path]) => !path.startsWith('/api/products/pharmacy/'));
  for (const path of [list, change]) assert.equal(others.some(([, pattern]) => new RegExp(`^${pattern.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test('/api/' + path)), false, path);
  // The test runner compiles components to React.createElement calls.
  Object.assign(globalThis, { React: react });
  const page = '../apps/web/src/components/admin/pharmacy-products.tsx';
  const { PharmacyProducts } = await import(page) as { PharmacyProducts: react.FunctionComponent<{ list: undefined; query: ReturnType<typeof readPharmacyQuery>; thumbs: Record<string, string | null> }> };
  const html = renderToStaticMarkup(react.createElement(PharmacyProducts, { list: undefined, query: readPharmacyQuery({}), thumbs: {} }));
  assert.match(html, /Products are being set up/); assert.doesNotMatch(html, /<table|<form/);
});

test('a switch refreshes the storefront lists, and only reviewed answers cross the gateway', () => {
  assert.deepEqual(catalogMutationTags('POST', change), [catalogContentTags.products]);
  assert.deepEqual(catalogMutationTags('GET', list), []);
  assert.equal(pharmacySwitchConflict(change, { code: 'PRODUCT_UNAVAILABLE' }), 'PRODUCT_UNAVAILABLE');
  assert.equal(pharmacySwitchConflict(change, { code: 'SOMETHING_ELSE' }), null); assert.equal(pharmacySwitchConflict('products', { code: 'PRODUCT_UNAVAILABLE' }), null);
  assert.throws(() => projectAdminResponse(change, { id, available: true, changed: true, price: 4 }));
  assert.throws(() => upstreamQuery(list, new URLSearchParams({ filter: '{}' })));
  assert.equal(upstreamQuery(list, new URLSearchParams({ view: 'off', q: ' balm ' })), 'view=off&q=balm&limit=25&offset=0');
});

test('the address keeps the list state and ignores what it cannot read', () => {
  const query = readPharmacyQuery({ view: 'off', q: ' balm ', category: 'nope', offset: '25', extra: 'x' });
  assert.deepEqual(query, { view: 'off', q: 'balm', limit: 25, offset: 25 });
  assert.equal(pharmacyHref(query), '/admin/products?view=off&q=balm&offset=25');
  assert.equal(pharmacyHref(readPharmacyQuery({ view: 'hidden', offset: '-1', q: ['a', 'b'] })), '/admin/products');
});
