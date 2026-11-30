import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fetchRead } from '../apps/web/src/lib/server/api-read';
import { CatalogUnavailable, readCatalogResponse } from '../apps/web/src/lib/server/catalog-response';
import { withinDeadline } from '../apps/web/src/lib/server/deadline';

/** A fetch that answers (or throws) each listed outcome in turn and records what it was asked. */
function fake(...outcomes: (number | Error)[]) {
  const calls: RequestInit[] = [];
  const fetcher = (async (_url: unknown, init: RequestInit) => {
    calls.push(init);
    const outcome = outcomes[Math.min(calls.length, outcomes.length) - 1]!;
    if (outcome instanceof Error) throw outcome;
    return new Response(`answer ${calls.length}`, { status: outcome });
  }) as typeof fetch;
  return { calls, options: { fetcher, pauseMs: 0, now: () => 0 } };
}
const dropped = () => new TypeError('fetch failed', { cause: new Error('other side closed') });

test('a dropped connection or gateway answer is read once more, with a fresh timeout and the same cache policy', async () => {
  for (const first of [dropped(), 502, 503, 504]) {
    const api = fake(first, 200);
    const response = await fetchRead('http://api.invalid/x', { cache: 'no-store' }, 5000, api.options);
    assert.equal(await response.text(), 'answer 2');
    assert.equal(api.calls.length, 2);
    assert.equal(api.calls[1]!.cache, 'no-store');
    assert.notEqual(api.calls[0]!.signal, api.calls[1]!.signal);
  }
});

test('there is only ever one extra attempt, and its failure is reported', async () => {
  const gateway = fake(503, 503);
  assert.equal((await fetchRead('http://api.invalid/x', {}, 5000, gateway.options)).status, 503);
  assert.equal(gateway.calls.length, 2);
  const gone = fake(dropped(), dropped());
  await assert.rejects(fetchRead('http://api.invalid/x', {}, 5000, gone.options), /fetch failed/);
  assert.equal(gone.calls.length, 2);
});

test('timeouts, other answers, slow failures and writes are never repeated', async () => {
  const timeout = fake(new DOMException('too slow', 'TimeoutError'));
  await assert.rejects(fetchRead('http://api.invalid/x', {}, 5000, timeout.options), { name: 'TimeoutError' });
  assert.equal(timeout.calls.length, 1);
  for (const status of [200, 400, 404, 429, 500]) {
    const api = fake(status);
    assert.equal((await fetchRead('http://api.invalid/x', {}, 5000, api.options)).status, status);
    assert.equal(api.calls.length, 1, String(status));
  }
  for (const outcome of [503, dropped()]) {
    const api = fake(outcome);
    let clock = 0;
    await fetchRead('http://api.invalid/x', {}, 5000, { ...api.options, now: () => (clock += 2000) }).catch(() => undefined);
    assert.equal(api.calls.length, 1);
  }
  const write = fake(503);
  await fetchRead('http://api.invalid/x', { method: 'POST' }, 5000, write.options);
  assert.equal(write.calls.length, 1);
});

test('catalog failures record why and the status for server logs without changing the message', async () => {
  await assert.rejects(readCatalogResponse(new Response('', { status: 429 }), false, false), (error: unknown) => {
    assert.ok(error instanceof CatalogUnavailable);
    assert.deepEqual([error.message, error.reason, error.status], ['Catalog service unavailable', 'http', 429]);
    return true;
  });
  assert.equal('status' in new CatalogUnavailable('connection'), false);
});

test('a route deadline answers late work without waiting and ignores its later failure', async () => {
  assert.equal(await withinDeadline(Promise.resolve('ready'), 1000, () => 'late'), 'ready');
  let fail!: (error: Error) => void;
  const slow = new Promise<string>((_, reject) => { fail = reject; });
  assert.equal(await withinDeadline(slow, 5, () => 'late'), 'late');
  fail(new Error('after the answer'));
  await new Promise(resolve => setImmediate(resolve));
});

test('the live-order ticket answers inside its function limit and both error screens ask the server again', () => {
  const route = readFileSync('apps/web/src/app/api/admin/events/ticket/route.ts', 'utf8');
  const limit = Number(route.match(/maxDuration = (\d+)/)![1]) * 1000, answer = Number(route.match(/answerWithinMs = (\d+)/)![1]);
  assert.ok(answer <= limit - 1500, 'leaves time to send the answer');
  for (const file of ['apps/web/src/app/(admin)/admin/error.tsx', 'apps/web/src/app/(storefront)/error.tsx']) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /retry\(\)/, file);
    assert.doesNotMatch(source, /\breset\b\s*[:}),]/, file);
  }
});
