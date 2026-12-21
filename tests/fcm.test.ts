import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { readFcmCredentials, createFcmSender, signAssertion, orderAlertMessage, fcmEnabled, FcmFailure, type FcmCredentials } from '../apps/api/src/modules/notifications/fcm';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const credentials = (): FcmCredentials => ({ clientEmail: 'fcm-sender@example-project.iam.gserviceaccount.com', privateKey: pair.privateKey, projectId: 'example-project' });
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');
const tokenReply = () => new Response(JSON.stringify({ access_token: 'synthetic-access-token-value', expires_in: 3600 }), { status: 200 });
const fcmError = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const phone = 'synthetic-device-token-' + 'x'.repeat(40);
const signal = () => new AbortController().signal;

function harness(reply: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return String(url).includes('oauth2') ? tokenReply() : reply();
  }) as typeof fetch;
  let clock = 1_800_000_000_000;
  return { calls, send: createFcmSender(credentials(), { fetch: fetcher, now: () => clock }), advance: (ms: number) => { clock += ms; } };
}
const sendCalls = (calls: { url: string; init: RequestInit }[]) => calls.filter(call => call.url.includes('fcm.googleapis'));

test('credentials are read only from a complete service account, and nothing unusable throws or leaks', () => {
  const good = readFcmCredentials({ FCM_SERVICE_ACCOUNT_JSON: encode({ client_email: 'a@example-project.iam.gserviceaccount.com', private_key: pem, project_id: 'example-project' }) });
  assert.equal(good?.projectId, 'example-project');
  assert.equal(readFcmCredentials({ FCM_SERVICE_ACCOUNT_JSON: encode({ client_email: 'a@example-project.iam.gserviceaccount.com', private_key: pem }), FCM_PROJECT_ID: 'override-project' })?.projectId, 'override-project');
  for (const env of [{}, { FCM_SERVICE_ACCOUNT_JSON: '' }, { FCM_SERVICE_ACCOUNT_JSON: 'not base64 json' }, { FCM_SERVICE_ACCOUNT_JSON: encode({ client_email: 'x' }) },
    { FCM_SERVICE_ACCOUNT_JSON: encode({ client_email: 'a@example-project.iam.gserviceaccount.com', private_key: 'x'.repeat(200), project_id: 'example-project' }) },
    { FCM_SERVICE_ACCOUNT_JSON: encode({ client_email: 'a@example-project.iam.gserviceaccount.com', private_key: pem }) }]) assert.equal(readFcmCredentials(env), undefined);
  assert.equal(fcmEnabled({}), false); assert.equal(fcmEnabled({ FCM_ENABLED: 'TRUE' }), false); assert.equal(fcmEnabled({ FCM_ENABLED: 'true' }), true);
});

test('the Google sign-in assertion is a valid RS256 token scoped to messaging only', () => {
  const [header, claims, signature] = signAssertion(credentials(), 1_800_000_000).split('.') as [string, string, string];
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' });
  const body = JSON.parse(Buffer.from(claims, 'base64url').toString());
  assert.equal(body.scope, 'https://www.googleapis.com/auth/firebase.messaging'); assert.equal(body.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(body.exp - body.iat, 3600);
  assert.ok(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(pair.publicKey, Buffer.from(signature, 'base64url')));
});

test('the alert is a notification message that shows on a locked screen without any customer detail', () => {
  const body = orderAlertMessage(phone).message;
  assert.equal(body.token, phone); assert.equal(body.android.priority, 'HIGH'); assert.equal(body.android.notification.channel_id, 'new-orders');
  assert.equal(body.android.notification.sound, 'order_alarm'); assert.equal(body.android.notification.visibility, 'PRIVATE');
  assert.deepEqual(body.data, { type: 'order' });
  assert.doesNotMatch(JSON.stringify(body), /customer|phone|address|AED|OD\d/i);
});

test('a send uses one cached access token and posts the message with it', async () => {
  const h = harness(() => new Response('{"name":"projects/example-project/messages/1"}', { status: 200 }));
  await h.send(phone, signal()); await h.send(phone, signal());
  assert.equal(h.calls.filter(call => call.url.includes('oauth2')).length, 1);
  assert.equal(sendCalls(h.calls).length, 2);
  const first = sendCalls(h.calls)[0]!;
  assert.equal(first.url, 'https://fcm.googleapis.com/v1/projects/example-project/messages:send');
  assert.equal((first.init.headers as Record<string, string>).authorization, 'Bearer synthetic-access-token-value');
  assert.equal(first.init.redirect, 'error');
  h.advance(3_600_000); await h.send(phone, signal());
  assert.equal(h.calls.filter(call => call.url.includes('oauth2')).length, 2, 'refreshes once it is near expiry');
});

test('every FCM answer maps to exactly one outcome that decides whether a resend is allowed', async () => {
  const cases: [string, () => Response, FcmFailure['kind']][] = [
    ['unregistered by status', () => fcmError(404, { error: { status: 'NOT_FOUND', message: 'Requested entity was not found.' } }), 'unregistered'],
    ['unregistered by code', () => fcmError(400, { error: { status: 'INVALID_ARGUMENT', message: 'x', details: [{ '@type': 't', errorCode: 'UNREGISTERED' }] } }), 'unregistered'],
    ['bad token', () => fcmError(400, { error: { status: 'INVALID_ARGUMENT', message: 'The registration token is not a valid FCM registration token' } }), 'invalidToken'],
    ['other device project', () => fcmError(403, { error: { status: 'PERMISSION_DENIED', message: 'x', details: [{ errorCode: 'SENDER_ID_MISMATCH' }] } }), 'invalidToken'],
    ['our request is wrong, no phone to blame', () => fcmError(400, { error: { status: 'INVALID_ARGUMENT', message: 'Invalid JSON payload received.' } }), 'invalid'],
    ['permission setup', () => fcmError(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing role' } }), 'invalid'],
    ['rate limited', () => fcmError(429, { error: { status: 'QUOTA_EXCEEDED' } }), 'retryable'],
    ['unavailable', () => fcmError(503, { error: { status: 'UNAVAILABLE' } }), 'retryable'],
    ['internal error may have queued it', () => fcmError(500, { error: { status: 'INTERNAL' } }), 'uncertain'],
    ['expired access token', () => new Response('', { status: 401 }), 'retryable'],
    ['html from a proxy', () => new Response('<html>', { status: 502 }), 'uncertain'],
  ];
  for (const [name, reply, kind] of cases) {
    const h = harness(reply);
    await assert.rejects(h.send(phone, signal()), (error: unknown) => error instanceof FcmFailure && error.kind === kind, name);
  }
});

test('a lost connection after the request started is uncertain; a failed sign-in is safely retryable', async () => {
  const lost = createFcmSender(credentials(), { fetch: (async (url: string | URL | Request) => { if (String(url).includes('oauth2')) return tokenReply(); throw new TypeError('socket hang up'); }) as typeof fetch });
  await assert.rejects(lost(phone, signal()), (error: unknown) => error instanceof FcmFailure && error.kind === 'uncertain');
  const aborted = new AbortController(); aborted.abort();
  await assert.rejects(lost(phone, aborted.signal), (error: unknown) => error instanceof FcmFailure && error.kind === 'retryable');
  const noToken = createFcmSender(credentials(), { fetch: (async () => new Response('{}', { status: 400 })) as typeof fetch });
  await assert.rejects(noToken(phone, signal()), (error: unknown) => error instanceof FcmFailure && error.kind === 'retryable');
  const garbage = createFcmSender(credentials(), { fetch: (async () => new Response('{"access_token":1}', { status: 200 })) as typeof fetch });
  await assert.rejects(garbage(phone, signal()), (error: unknown) => error instanceof FcmFailure && error.kind === 'retryable');
});

test('an expired access token is dropped so the next send signs in again', async () => {
  let first = true;
  const h = harness(() => { if (first) { first = false; return new Response('', { status: 401 }); } return new Response('{}', { status: 200 }); });
  await assert.rejects(h.send(phone, signal()));
  await h.send(phone, signal());
  assert.equal(h.calls.filter(call => call.url.includes('oauth2')).length, 2);
});
