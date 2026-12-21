import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
const require = createRequire(import.meta.url);
const { startFcmPush } = require('../backend/integrations/fcm.cjs') as { startFcmPush: (getDb: () => Promise<never>, env: Record<string, string>, options?: object) => Promise<{ stop(): Promise<void> } | undefined> };
const account = () => Buffer.from(JSON.stringify({ client_email: 'a@example-project.iam.gserviceaccount.com', project_id: 'example-project',
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() })).toString('base64');
const neverCalled = async () => { assert.fail('The database must not be touched'); };

async function logged(run: () => Promise<unknown>) {
  const lines: string[] = [], original = console.error; console.error = (value: unknown) => { lines.push(String(value)); };
  try { return { result: await run(), lines }; } finally { console.error = original; }
}

test('the Android alert worker does not exist unless FCM_ENABLED is exactly true', async () => {
  for (const env of [{}, { FCM_ENABLED: 'false' }, { FCM_ENABLED: '1' }, { FCM_ENABLED: 'TRUE', FCM_SERVICE_ACCOUNT_JSON: account() }]) {
    const { result, lines } = await logged(() => startFcmPush(neverCalled, env));
    assert.equal(result, undefined); assert.deepEqual(lines, []);
  }
});

test('enabled with missing or unusable credentials it does nothing, logs one line and reveals nothing', async () => {
  for (const env of [{ FCM_ENABLED: 'true' }, { FCM_ENABLED: 'true', FCM_SERVICE_ACCOUNT_JSON: 'garbage-credential-value' }]) {
    const { result, lines } = await logged(() => startFcmPush(neverCalled, env));
    assert.equal(result, undefined); assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]!).event, 'fcm_credentials_unusable'); assert.doesNotMatch(lines[0]!, /garbage|PRIVATE|client_email/);
  }
});

test('a database failure while starting never throws into start-up', async () => {
  const { result, lines } = await logged(() => startFcmPush(async () => { throw new Error('down'); }, { FCM_ENABLED: 'true', FCM_SERVICE_ACCOUNT_JSON: account() }));
  assert.equal(result, undefined); assert.equal(lines.length, 1); assert.equal(JSON.parse(lines[0]!).event, 'fcm_worker_not_started');
});
