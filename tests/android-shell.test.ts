import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceRegisterSchema, deviceHeartbeatSchema } from '@almina/contracts';
import { isAndroidShell, startAndroidShell, unregisterAndroidShell, type ShellDeps } from '../apps/web/src/lib/admin/android-shell';

const shellUa = 'Mozilla/5.0 (Linux; Android 17; SM-S911B) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36 AlminaAndroid/1.0.0';
const tick = () => new Promise(resolve => setTimeout(resolve, 5));
const token = 'fcm-synthetic-' + 'x'.repeat(40) + ':APA91bSynthetic';

function fixture(options: { userAgent?: string; receive?: string; statuses?: Record<string, number>; model?: string; stored?: Record<string, string> } = {}) {
  const log: string[] = [], requests: { method: string; url: string; body: unknown }[] = [], handlers = new Map<string, (data: { value?: string }) => void>(), channels: Record<string, unknown>[] = [];
  const store = new Map(Object.entries(options.stored ?? {})), timers: (() => void)[] = [];
  let permission = options.receive ?? 'granted';
  const deps: ShellDeps = {
    userAgent: options.userAgent ?? shellUa,
    plugins: {
      PushNotifications: {
        async checkPermissions() { log.push('check'); return { receive: permission }; },
        async requestPermissions() { log.push('request'); permission = 'granted'; return { receive: permission }; },
        async createChannel(channel) { log.push('channel'); channels.push(channel); },
        async listChannels() { return { channels: [{ id: 'new-orders', importance: 5, sound: 'order_alarm' }] }; },
        async register() { log.push('register'); }, async unregister() { log.push('unregister'); },
        addListener(event, handler) { handlers.set(event, handler); return { remove() { handlers.delete(event); } }; },
      },
      Device: { async getInfo() { return { model: options.model ?? 'SM-S911B', osVersion: '17' }; } },
    },
    fetch: (async (url: string, init: RequestInit) => {
      const method = String(init.method), key = method === 'POST' ? 'POST' : method;
      requests.push({ method, url: String(url), body: init.body ? JSON.parse(String(init.body)) : undefined }); log.push(method);
      const status = options.statuses?.[key] ?? 200; return new Response('{}', { status });
    }) as unknown as typeof fetch,
    storage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value); }, removeItem: key => { store.delete(key); } },
    uuid: () => '0f8fad5b-d9cb-469f-a165-70867728950e',
    setInterval: handler => { timers.push(handler); return timers.length; }, clearInterval: () => undefined,
    onPermissionDenied: () => { log.push('denied'); },
  };
  return { deps, log, requests, handlers, channels, store, timers };
}

test('ordinary browsers: the token is absent, so nothing starts', async () => {
  assert.equal(isAndroidShell('Mozilla/5.0 Chrome/140'), false);
  assert.equal(isAndroidShell(shellUa), true);
  assert.equal(isAndroidShell('AlminaAndroid/1.0'), false);
  const f = fixture({ userAgent: 'Mozilla/5.0 (Linux; Android 17) Chrome/140' });
  startAndroidShell(f.deps)(); await tick();
  assert.deepEqual(f.log, []); assert.equal(f.requests.length, 0);
  startAndroidShell(undefined)(); // no native bridge at all
});

test('first run: asks permission, creates the alarm channel, registers once the token arrives', async () => {
  const f = fixture({ receive: 'prompt' }); const stop = startAndroidShell(f.deps); await tick();
  assert.deepEqual(f.log.slice(0, 4), ['check', 'request', 'channel', 'register']);
  assert.equal(f.channels[0]!.id, 'new-orders'); assert.equal(f.channels[0]!.sound, 'order_alarm'); assert.equal(f.channels[0]!.importance, 5);
  assert.equal(f.requests.length, 0); // Nothing is sent before there is a token.
  f.handlers.get('registration')!({ value: token }); await tick();
  const post = f.requests.at(-1)!; assert.equal(post.method, 'POST'); assert.equal(post.url, '/api/admin/devices');
  assert.ok(deviceRegisterSchema.safeParse(post.body).success, JSON.stringify(post.body));
  assert.equal((post.body as { installId: string }).installId, '0f8fad5b-d9cb-469f-a165-70867728950e'); assert.equal(f.store.get('almina.shell.token'), token);
  stop(); assert.equal(f.handlers.size, 0);
});

test('later runs refresh health with a heartbeat, and a changed token is sent with it', async () => {
  const f = fixture({ stored: { 'almina.shell.installId': '0f8fad5b-d9cb-469f-a165-70867728950e', 'almina.shell.token': token } });
  startAndroidShell(f.deps); await tick();
  const beat = f.requests.at(-1)!; assert.equal(beat.method, 'PUT'); assert.equal(beat.url, '/api/admin/devices/0f8fad5b-d9cb-469f-a165-70867728950e');
  assert.ok(deviceHeartbeatSchema.safeParse(beat.body).success); assert.equal('token' in (beat.body as object), false);
  const fresh = token.replace('Synthetic', 'Rotated'); f.handlers.get('registration')!({ value: fresh }); await tick();
  const refreshed = f.requests.at(-1)!; assert.equal(refreshed.method, 'PUT'); assert.equal((refreshed.body as { token: string }).token, fresh); assert.equal(f.store.get('almina.shell.token'), fresh);
  const before = f.requests.length; f.timers[0]!(); await tick(); assert.equal(f.requests.length, before + 1); // the periodic heartbeat
});

test('a device the server forgot is registered again when a token arrives', async () => {
  const f = fixture({ statuses: { PUT: 404 }, stored: { 'almina.shell.installId': '0f8fad5b-d9cb-469f-a165-70867728950e', 'almina.shell.token': token } });
  startAndroidShell(f.deps); await tick();
  assert.deepEqual(f.requests.map(r => r.method), ['PUT']); // App-open heartbeat alone cannot re-register without a token event.
  f.handlers.get('registration')!({ value: token }); await tick();
  assert.deepEqual(f.requests.map(r => r.method), ['PUT', 'PUT', 'POST']);
});

test('support switched off on the server (404) or signed out (401) ends quietly with no retries', async () => {
  for (const status of [404, 401]) {
    const f = fixture({ statuses: { POST: status } }); startAndroidShell(f.deps); await tick();
    f.handlers.get('registration')!({ value: token }); await tick(); f.handlers.get('registration')!({ value: token }); await tick(); f.timers[0]!(); await tick();
    assert.equal(f.requests.length, 1, `status ${status}`); assert.equal(f.store.has('almina.shell.token'), false);
  }
});

test('refused notification permission is reported once and nothing registers', async () => {
  const f = fixture({ receive: 'denied' }); startAndroidShell(f.deps); await tick();
  assert.ok(f.log.includes('denied')); assert.equal(f.log.includes('register'), false); assert.equal(f.requests.length, 0);
});

test('device details are cleaned to what the server accepts', async () => {
  const f = fixture({ model: '  <b>Pixel 9 Pro</b>  ' }); startAndroidShell(f.deps); await tick();
  f.handlers.get('registration')!({ value: token }); await tick();
  const body = f.requests.at(-1)!.body as { model: string }; assert.equal(body.model, 'bPixel 9 Pro/b'); assert.ok(deviceRegisterSchema.safeParse(f.requests.at(-1)!.body).success);
  const none = fixture({ model: '<>' }); startAndroidShell(none.deps); await tick(); none.handlers.get('registration')!({ value: token }); await tick();
  assert.equal('model' in (none.requests.at(-1)!.body as object), false);
});

test('sign-out removes the phone from the server first, then drops the push token, and never throws', async () => {
  const f = fixture({ stored: { 'almina.shell.installId': '0f8fad5b-d9cb-469f-a165-70867728950e', 'almina.shell.token': token } });
  await unregisterAndroidShell(f.deps);
  assert.deepEqual(f.log.filter(entry => entry === 'DELETE' || entry === 'unregister'), ['DELETE', 'unregister']);
  assert.equal(f.requests.at(-1)!.url, '/api/admin/devices/0f8fad5b-d9cb-469f-a165-70867728950e'); assert.equal(f.store.has('almina.shell.token'), false);
  const broken = fixture({ stored: { 'almina.shell.installId': '0f8fad5b-d9cb-469f-a165-70867728950e', 'almina.shell.token': token } });
  broken.deps.fetch = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  await unregisterAndroidShell(broken.deps); assert.ok(broken.log.includes('unregister'));
  const outside = fixture({ userAgent: 'Mozilla/5.0 Chrome/140' }); await unregisterAndroidShell(outside.deps); assert.deepEqual(outside.log, []);
});
