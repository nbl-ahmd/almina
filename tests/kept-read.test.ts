import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Db } from 'mongodb';
import { keptRead } from '../apps/api/src/modules/operations/kept-read';
import { databaseBusy } from '../apps/api/src/http/errors';

const db = {} as Db, settle = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  let time = 0; const answers: { resolve: (value: string) => void; reject: (error: Error) => void }[] = [];
  const read = keptRead(() => new Promise<string>((resolve, reject) => { answers.push({ resolve, reject }); }), { freshMs: 100, staleMs: 1000, retryMs: 50 }, () => time);
  return { read, answers, at: (value: number) => { time = value; } };
}
test('requests share one read, and an ageing copy is used while one refresh runs behind it', async () => {
  const { read, answers, at } = fixture();
  const both = Promise.all([read.read(db), read.read(db)]);
  assert.equal(answers.length, 1); answers[0]!.resolve('one'); assert.deepEqual(await both, ['one', 'one']);
  at(99); await read.read(db); assert.equal(answers.length, 1);
  at(100); assert.deepEqual(await Promise.all([read.read(db), read.read(db)]), ['one', 'one']); assert.equal(answers.length, 2);
  answers[1]!.resolve('two'); await settle(); assert.equal(await read.read(db), 'two');
});
test('a failed read keeps the last copy whatever its age and is not repeated at once; with no copy the failure is reported', async () => {
  const { read, answers, at } = fixture();
  const first = read.read(db); answers[0]!.reject(Error('slow')); await assert.rejects(first, /slow/);
  const second = read.read(db); assert.equal(answers.length, 2, 'with nothing kept, the next request tries again'); answers[1]!.resolve('one'); await second;
  at(5000); const old = read.read(db); answers[2]!.reject(Error('slow')); assert.equal(await old, 'one');
  at(5049); assert.equal(await read.read(db), 'one'); assert.equal(answers.length, 3);
  at(5050); const late = read.read(db); assert.equal(answers.length, 4); answers[3]!.resolve('two'); assert.equal(await late, 'two', 'a very old copy waits for the refresh');
});
test('forgetting a copy means a read already on its way cannot bring the old answer back', async () => {
  const { read, answers } = fixture();
  const before = read.read(db); read.forget(db);
  const after = read.read(db); assert.equal(answers.length, 2);
  answers[1]!.resolve('new'); assert.equal(await after, 'new'); answers[0]!.resolve('old'); await before;
  assert.equal(await read.read(db), 'new');
});
test('a slow or unreachable database is a 503 on the older routes too, and other database errors are not', () => {
  assert.equal(databaseBusy({ name: 'MongoServerError', code: 50 }), true);
  assert.equal(databaseBusy({ name: 'MongoWaitQueueTimeoutError' }), true); assert.equal(databaseBusy({ name: 'MongoNetworkError' }), true);
  assert.equal(databaseBusy({ name: 'MongoServerError', code: 11000 }), false); assert.equal(databaseBusy(new Error('x')), false); assert.equal(databaseBusy(null), false);
  assert.match(readFileSync('backend/app.js', 'utf8'), /domain\.databaseBusy\(error\) \? 503/);
});
test('the server warms the storefront before it accepts visitors, and a failed warm-up does not stop it', () => {
  const source = readFileSync('backend/server.js', 'utf8'), warm = source.indexOf('domain.warmStorefront(');
  assert.ok(warm > 0 && warm < source.indexOf('server.listen('));
  assert.match(source.slice(warm, source.indexOf('server.listen(')), /\.catch\(\(\) => undefined\)/);
});
