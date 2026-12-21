import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { metaSignal } from '../packages/contracts/src/meta-signal';
import { checkoutInputSchema } from '../packages/contracts/src/commerce';
import { createMetaSender, metaCapiEnabled, MetaFailure, purchaseDecision, purchaseEvent, readMetaCapi } from '../apps/api/src/modules/notifications/meta-purchase';

const require = createRequire(import.meta.url);
const { startMetaCapi } = require('../backend/integrations/meta-capi.cjs') as { startMetaCapi: (getDb: () => Promise<never>, env: Record<string, string>) => Promise<unknown> };
const id = '12345678-1234-4234-8234-123456789abc';
const env = { META_CAPI_ENABLED: 'true', META_PIXEL_ID: '1211709261204777', META_CAPI_ACCESS_TOKEN: 'SYNTHETICTOKEN'.repeat(4) };

test('the browser block keeps only a v4 event id and well-formed Meta browser ids', () => {
  assert.deepEqual(metaSignal({ eventId: id, fbp: 'fb.1.1700000000000.123456789', fbc: 'fb.1.1700000000000.AbC-_123', extra: 'x' }), { eventId: id, fbp: 'fb.1.1700000000000.123456789', fbc: 'fb.1.1700000000000.AbC-_123' });
  assert.deepEqual(metaSignal({ eventId: id, fbp: 'a@b.c', fbc: '<script>' }), { eventId: id });
  for (const bad of [undefined, null, 'x', [], {}, { eventId: 'nope' }, { eventId: id.toUpperCase() }]) assert.equal(metaSignal(bad), undefined);
});

test('checkout input accepts the block, drops a bad one, and refuses nothing because of it', () => {
  const base = { customer: { name: 'A B', mobile: '0501234567', email: 'a@example.invalid', emirate: 'Ras al-Khaimah', city: 'C', address: 'Street 1', payment: 'cash' }, items: [{ productId: 'a'.repeat(24), quantity: 1 }], idempotencyKey: id };
  assert.equal(checkoutInputSchema.safeParse({ ...base, metaSignal: { eventId: id } }).data?.metaSignal?.eventId, id);
  const bad = checkoutInputSchema.safeParse({ ...base, metaSignal: 'garbage' });
  assert.equal(bad.success, true); assert.equal(bad.data?.metaSignal, undefined);
});

test('it is off unless exactly true, and unusable settings give no sender and never reveal a value', async () => {
  assert.equal(metaCapiEnabled({}), false); assert.equal(metaCapiEnabled({ META_CAPI_ENABLED: 'TRUE' }), false); assert.equal(metaCapiEnabled(env), true);
  assert.ok(readMetaCapi(env));
  for (const bad of [{ ...env, META_PIXEL_ID: 'abc' }, { ...env, META_CAPI_ACCESS_TOKEN: '' }, { ...env, META_CAPI_ACCESS_TOKEN: 'short' }, { ...env, META_GRAPH_VERSION: 'latest' }, { ...env, META_CAPI_TEST_EVENT_CODE: 'x y' }])
    assert.equal(readMetaCapi(bad), undefined);
  const never = async () => { assert.fail('The database must not be touched'); };
  assert.equal(await startMetaCapi(never, {}), undefined);
  const lines: string[] = [], original = console.error; console.error = (value: unknown) => { lines.push(String(value)); };
  try { assert.equal(await startMetaCapi(never, { ...env, META_CAPI_ACCESS_TOKEN: 'short' }), undefined); } finally { console.error = original; }
  assert.equal(lines.length, 1); assert.doesNotMatch(lines[0]!, /SYNTHETIC|short/);
});

test('the event carries the stored total and the shared id, and no product, name or contact detail', () => {
  const now = 1_800_000_000;
  const event = purchaseEvent({ orderId: 1, eventId: id, fbp: 'fb.1.1700000000000.1', ip: '203.0.113.9', userAgent: 'agent' },
    { totals: { totalMinor: 12345 }, createdAt: new Date((now - 60) * 1000) }, 'https://alminapharmacy.com', now)!;
  assert.equal(event.event_name, 'Purchase'); assert.equal(event.event_id, id); assert.equal(event.event_time, now - 60);
  assert.deepEqual(event.custom_data, { currency: 'AED', value: 123.45 });
  assert.equal(event.event_source_url, 'https://alminapharmacy.com/checkout'); assert.equal(event.user_data.client_ip_address, '203.0.113.9');
  assert.deepEqual(Object.keys(event.custom_data), ['currency', 'value']);
  assert.equal(purchaseEvent({ orderId: 1, eventId: id }, { totals: { totalMinor: 0 } }, 'https://x.example', now), undefined);
  assert.equal(purchaseEvent({ orderId: 1, eventId: id }, {}, 'https://x.example', now), undefined);
});

test('a card order waits for payment; cash sends; test, refunded, cancelled and wholesale orders never send', () => {
  const now = Date.now(), fresh = new Date(now - 60_000);
  const card = (payment: object) => ({ payment: { provider: 'stripe', testMode: false, ...payment } });
  assert.equal(purchaseDecision({ payment: { provider: 'cash' } }, now, fresh), 'send');
  assert.equal(purchaseDecision(card({ state: 'paid' }), now, fresh), 'send');
  assert.equal(purchaseDecision(card({ state: 'awaiting_payment' }), now, fresh), 'wait');
  assert.equal(purchaseDecision(card({ state: 'awaiting_payment' }), now, new Date(now - 3 * 3600_000)), 'expire');
  assert.equal(purchaseDecision(card({ state: 'paid', testMode: true }), now, fresh), 'skip');
  assert.equal(purchaseDecision(card({ state: 'paid', refundRequested: true }), now, fresh), 'skip');
  assert.equal(purchaseDecision(card({ state: 'refunded' }), now, fresh), 'skip');
  assert.equal(purchaseDecision(card({ state: 'expired' }), now, fresh), 'skip');
  assert.equal(purchaseDecision({ status: 'cancelled', payment: { provider: 'cash' } }, now, fresh), 'skip');
  assert.equal(purchaseDecision({ channel: 'wholesale', payment: { provider: 'cash' } }, now, fresh), 'skip');
  assert.equal(purchaseDecision(null, now, fresh), 'skip');
});

test('the sender keeps the token out of the address, adds the test code, and classifies failures', async () => {
  const config = readMetaCapi({ ...env, META_CAPI_TEST_EVENT_CODE: 'TEST12345' })!;
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const reply = (status: number) => (async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return new Response('{}', { status }); }) as typeof fetch;
  const event = purchaseEvent({ orderId: 1, eventId: id }, { totals: { totalMinor: 500 } }, 'https://alminapharmacy.com', 1_800_000_000)!;
  await createMetaSender(config, reply(200))([event], new AbortController().signal);
  assert.equal(calls[0]!.url, 'https://graph.facebook.com/v25.0/1211709261204777/events');
  assert.doesNotMatch(calls[0]!.url, /SYNTHETIC|token/i); assert.equal(calls[0]!.body.test_event_code, 'TEST12345'); assert.ok(calls[0]!.body.access_token);
  for (const [status, kind] of [[400, 'rejected'], [401, 'rejected'], [429, 'retryable'], [500, 'retryable']] as const)
    await assert.rejects(createMetaSender(config, reply(status))([event], new AbortController().signal), (error: unknown) => error instanceof MetaFailure && error.kind === kind && !/SYNTHETIC/.test(String(error)));
  await assert.rejects(createMetaSender(config, (async () => { throw new Error('offline'); }) as typeof fetch)([event], new AbortController().signal), (error: unknown) => error instanceof MetaFailure && error.kind === 'retryable');
});
