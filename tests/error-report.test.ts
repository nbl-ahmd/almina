import assert from 'node:assert/strict';
import test from 'node:test';
import { createErrorReporter, safeFrames, safeRoute } from '../packages/config/src/error-report';
import { errorHandler } from '../apps/api/src/http/errors';
import { HttpError } from '../apps/api/src/errors';
import { createLogger } from '../packages/config/src/logger';

const key = `phc_${'a'.repeat(40)}`;
function recorder() {
  const bodies: { event: string; distinct_id: string; properties: Record<string, unknown> }[] = [];
  const send = (async (_url: unknown, init?: { body?: unknown }) => { bodies.push(JSON.parse(String(init?.body))); return new Response('{}'); }) as unknown as typeof fetch;
  return { bodies, send };
}

test('a server fault is reported without its message or any identifier', async () => {
  const { bodies, send } = recorder();
  const reports = createErrorReporter({ key, service: 'api', environment: 'production', send });
  await reports.error(new TypeError('shopper@example.invalid typed 0501234567'), { route: '/api/v1/admin/orders/64f0c0ffee64f0c0ffee64f0/receipt?token=secret', method: 'GET', status: 500 });
  assert.equal(bodies.length, 1);
  const text = JSON.stringify(bodies[0]);
  for (const secret of ['shopper@', '0501234567', '64f0c0ffee', 'secret']) assert.ok(!text.includes(secret), secret);
  assert.equal(bodies[0]!.event, '$exception');
  assert.equal(bodies[0]!.properties.route, '/api/v1/admin/orders/:id/receipt');
  assert.equal(bodies[0]!.properties.$process_person_profile, false);
  const [item] = bodies[0]!.properties.$exception_list as { type: string; stacktrace?: { frames: { filename: string }[] } }[];
  assert.equal(item!.type, 'TypeError');
  // PostHog stores a `resolved` trace it did not make itself, but never groups it into an issue.
  assert.equal((item!.stacktrace as { type?: string }).type, 'raw');
  assert.ok(item!.stacktrace!.frames.some(frame => frame.filename.endsWith('error-report.test.ts')), 'the place in our code is kept');
});

test('identifiers are removed from routes and page patterns are kept', () => {
  assert.equal(safeRoute('/products/[slug]'), '/products/[slug]');
  assert.equal(safeRoute('/(storefront)/categories/[[...path]]'), '/(storefront)/categories/[[...path]]');
  assert.equal(safeRoute('/account/orders/OD5067'), '/account/orders/:id');
  assert.equal(safeRoute('/api/v1/checkout/quote'), '/api/v1/checkout/quote');
  assert.equal(safeRoute('https://elsewhere.invalid/x'), undefined);
  assert.deepEqual(safeFrames('not an error'), []);
});

test('reporting is off without a key, survives a failed send, and stops during a storm', async () => {
  const off = recorder();
  await createErrorReporter({ service: 'web', environment: 'production', send: off.send }).error(new Error('x'));
  await createErrorReporter({ key: 'phx_personal', service: 'web', environment: 'production', send: off.send }).error(new Error('x'));
  assert.equal(off.bodies.length, 0);
  await createErrorReporter({ key, service: 'web', environment: 'production', send: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch }).error(new Error('x'));
  const storm = recorder(); let time = 0;
  const reports = createErrorReporter({ key, service: 'web', environment: 'production', send: storm.send, now: () => time, perMinute: 3 });
  for (let index = 0; index < 10; index++) await reports.error(new Error('x'));
  assert.equal(storm.bodies.length, 3);
  time = 60000; await reports.error(new Error('x'));
  assert.equal(storm.bodies.length, 4);
});

test('a refused checkout is logged and charted with its reason; other refusals are only logged', () => {
  const lines: string[] = [], { bodies, send } = recorder();
  const logger = createLogger({ service: 'api', environment: 'production', write: line => lines.push(line) });
  const handle = errorHandler(logger, undefined, createErrorReporter({ key, service: 'api', environment: 'production', send }));
  const run = (path: string, error: Error) => {
    const response = { writableEnded: false, headersSent: false, locals: { requestId: '0d614be8-7697-4c01-87e6-32b153bc1ee8' }, set() { return response; }, status() { return response; }, json() { return response; } };
    handle(error, { path, method: 'POST' } as never, response as never, () => undefined);
  };
  run('/api/v1/checkout/quote', new HttpError(409, 'COUPON_NOT_APPLICABLE'));
  run('/api/v1/customers/profile', new HttpError(401, 'UNAUTHORIZED'));
  run('/api/v1/catalog/products', new TypeError('private'));
  assert.equal(JSON.parse(lines[0]!).errorCode, 'COUPON_NOT_APPLICABLE');
  assert.equal(JSON.parse(lines[1]!).errorCode, 'UNAUTHORIZED');
  assert.deepEqual(bodies.map(body => [body.event, body.properties.error_code]), [['server_refusal', 'COUPON_NOT_APPLICABLE'], ['$exception', undefined]]);
  assert.ok(!lines.join().includes('private') && !JSON.stringify(bodies).includes('private'));
});
