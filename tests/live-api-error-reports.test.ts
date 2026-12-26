import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';

const require = createRequire(import.meta.url);

test('the API that production starts reports refusals and faults', async t => {
  const { createLegacyApp } = require('../backend/app.js') as { createLegacyApp(options: object): Express };
  const seen: [string, string | undefined, string | undefined, number | undefined][] = [];
  type Fields = { route?: string; code?: string; status?: number };
  const origin = 'https://alminapharmacy.com';
  const app = createLegacyApp({ origins: [origin], development: false, trustProxy: false, getCommerceDb: async () => { throw new TypeError('private detail'); },
    errorReports: { error: async (_error: unknown, fields: Fields) => { seen.push(['error', fields.route, fields.code, fields.status]); }, refusal: async (fields: Fields) => { seen.push(['refusal', fields.route, fields.code, fields.status]); } } });
  const server = app.listen(0, '127.0.0.1'); t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const refused = await fetch(base + '/api/v1/checkout/quote', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'X-CSRF-Protection': '1' }, body: '{}' });
  assert.equal(refused.status, 400);
  assert.deepEqual(seen, [['refusal', '/api/v1/checkout/quote', 'INVALID_REQUEST', 400]]);
  const failed = await fetch(base + '/api/v1/growth/coupons');
  assert.ok(failed.status >= 500);
  assert.deepEqual(seen.at(-1)?.slice(0, 2), ['error', '/api/v1/growth/coupons']);
  assert.ok(!(await failed.text()).includes('private detail'));
  // The process Render runs has to hand the reporter over; nothing else would notice if it stopped.
  assert.match(readFileSync('backend/server.js', 'utf8'), /createLegacyApp\(\{ errorReports,/);
});
