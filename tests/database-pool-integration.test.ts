import assert from 'node:assert/strict';
import { connect, createServer, type Socket } from 'node:net';
import { test } from 'node:test';
import { createPersistentDatabase } from '../apps/api/src/modules/operations/persistent-database';
import { retainedRuntimeConfiguration } from '../apps/api/src/modules/operations/runtime';

const uri = process.env.COMMERCE_TEST_URI;

// Sits between the client and the database and can make every new connection slow to open, as production's sometimes are.
async function slowProxy(target: URL) {
  let delayMs = 0;
  const sockets = new Set<Socket>();
  const server = createServer(client => {
    const upstream = connect(Number(target.port || 27017), target.hostname);
    for (const socket of [client, upstream]) { sockets.add(socket); socket.on('error', () => socket.destroy()); socket.on('close', () => { client.destroy(); upstream.destroy(); }); }
    client.pause();
    setTimeout(() => { client.pipe(upstream); upstream.pipe(client); client.resume(); }, delayMs);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as { port: number }).port, slow: (ms: number) => { delayMs = ms; },
    close: () => { for (const socket of sockets) socket.destroy(); server.close(); } };
}

test('a burst of requests survives connections that take longer than three seconds to open', { skip: !uri }, async () => {
  const proxy = await slowProxy(new URL(uri!));
  const runtime = retainedRuntimeConfiguration({ APP_ENV: 'development', AUTH_ALLOWED_ORIGINS: 'http://localhost:3000',
    MONGODB_URI: `mongodb://127.0.0.1:${proxy.port}/almina_pool?directConnection=true` });
  const burst = async (options: typeof runtime.mongoOptions | object, size: number) => {
    proxy.slow(0);
    const database = createPersistentDatabase({ ...runtime, mongoOptions: options as typeof runtime.mongoOptions });
    await database.connect();
    const db = database.getDb();
    try {
      await new Promise(resolve => setTimeout(resolve, 1500)); // lets the warm connections open
      proxy.slow(3500);
      // Each command holds its connection briefly, so the burst needs more than are open.
      return await Promise.allSettled(Array.from({ length: size }, () => db.admin().command({ ping: 1 })));
    } finally { await database.close(); }
  };
  const warnings: string[] = [], warn = console.warn;
  console.warn = (line: string) => { warnings.push(line); };
  try {
    const before = await burst({ ...runtime.mongoOptions, minPoolSize: 0, waitQueueTimeoutMS: 3000 }, 4);
    assert.ok(before.some(result => result.status === 'rejected' && result.reason.name === 'MongoWaitQueueTimeoutError'), 'the old limits reproduce the production error');
    const report = JSON.parse(warnings.find(line => line.includes('database_checkout_failed'))!);
    assert.equal(report.reason, 'timeout');
    assert.ok(report.waitedMs >= 2900 && report.open >= 1);
    const after = await burst(runtime.mongoOptions, 4);
    assert.deepEqual(after.filter(result => result.status === 'rejected'), []);
  } finally { console.warn = warn; proxy.close(); }
});
