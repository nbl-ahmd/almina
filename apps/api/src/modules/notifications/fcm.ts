import { createPrivateKey, createSign, type KeyObject } from 'node:crypto';
import { z } from 'zod';

/** Sending to the Android app through Firebase Cloud Messaging (HTTP v1). Off unless FCM_ENABLED is exactly "true".
 *  Nothing here throws into a worker: a missing or malformed credential just means no sender exists. */
export const fcmEnabled = (env: Record<string, string | undefined> = process.env) => env.FCM_ENABLED === 'true';

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const projectId = z.string().regex(/^[a-z][a-z0-9-]{4,29}$/);
const serviceAccount = z.object({ client_email: z.email().max(254), private_key: z.string().min(100).max(8192), project_id: projectId.optional() });

export type FcmCredentials = { clientEmail: string; privateKey: KeyObject; projectId: string };

/** Reads FCM_SERVICE_ACCOUNT_JSON (base64) and FCM_PROJECT_ID. Returns undefined, never a value or an error text, when unusable. */
export function readFcmCredentials(env: Record<string, string | undefined> = process.env): FcmCredentials | undefined {
  const encoded = env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!encoded) return undefined;
  try {
    const account = serviceAccount.parse(JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')));
    const project = projectId.parse(env.FCM_PROJECT_ID?.trim() || account.project_id);
    return { clientEmail: account.client_email, privateKey: createPrivateKey(account.private_key), projectId: project };
  } catch { return undefined; }
}

/** unregistered: the phone no longer has this token. invalidToken: the token itself was rejected. invalid: our request or setup
 *  was rejected, so no phone should be blamed. retryable: provably not delivered. uncertain: may have been delivered. */
export class FcmFailure extends Error {
  constructor(readonly kind: 'unregistered' | 'invalidToken' | 'invalid' | 'retryable' | 'uncertain') { super('FCM delivery unavailable'); }
}

const b64 = (value: string | Buffer) => Buffer.from(value).toString('base64url');
export function signAssertion(credentials: FcmCredentials, nowSeconds: number) {
  const body = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: credentials.clientEmail, scope: SCOPE, aud: TOKEN_ENDPOINT, iat: nowSeconds, exp: nowSeconds + 3600 }))}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(credentials.privateKey).toString('base64url')}`;
}

/** Generic on purpose: the text may show on a locked screen, so it names no customer, product or amount. */
export function orderAlertMessage(token: string) {
  return { message: { token, notification: { title: 'New order', body: 'A new order is waiting to be confirmed.' },
    android: { priority: 'HIGH', ttl: '600s', notification: { channel_id: 'new-orders', sound: 'order_alarm', visibility: 'PRIVATE', tag: 'order-alarm',
      notification_priority: 'PRIORITY_MAX', default_vibrate_timings: true, default_light_settings: true } },
    data: { type: 'order' } } };
}

type Options = { fetch?: typeof fetch; now?: () => number; sendEndpoint?: string; tokenEndpoint?: string };

export function createFcmSender(credentials: FcmCredentials, options: Options = {}) {
  const http = options.fetch ?? fetch, now = options.now ?? Date.now;
  const tokenEndpoint = options.tokenEndpoint ?? TOKEN_ENDPOINT;
  const sendEndpoint = options.sendEndpoint ?? `https://fcm.googleapis.com/v1/projects/${credentials.projectId}/messages:send`;
  let cached: { value: string; expiresAt: number } | undefined, pending: Promise<string> | undefined;
  async function accessToken(signal: AbortSignal): Promise<string> {
    if (cached && cached.expiresAt - 60000 > now()) return cached.value;
    pending ??= (async () => {
      try {
        const response = await http(tokenEndpoint, { method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signAssertion(credentials, Math.floor(now() / 1000)) }) });
        if (!response.ok) { void response.body?.cancel().catch(() => undefined); throw new FcmFailure('retryable'); }
        const body = z.object({ access_token: z.string().min(20).max(4096), expires_in: z.number().int().min(60).max(7200) }).parse(await response.json());
        cached = { value: body.access_token, expiresAt: now() + body.expires_in * 1000 };
        return cached.value;
      } catch (error) { throw error instanceof FcmFailure ? error : new FcmFailure('retryable'); } // No message has left yet, so a retry is safe.
      finally { pending = undefined; }
    })();
    return pending;
  }
  /** One send, no internal retry: the caller owns the receipt that decides whether a repeat is allowed. */
  return async function send(token: string, signal: AbortSignal, message: object = orderAlertMessage(token)): Promise<void> {
    if (signal.aborted) throw new FcmFailure('retryable');
    const bearer = await accessToken(signal);
    let response: Response;
    try {
      response = await http(sendEndpoint, { method: 'POST', redirect: 'error', signal, headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify(message) });
    } catch { throw new FcmFailure('uncertain'); } // Timeout or network loss after the request started: it may have arrived.
    if (response.ok) { void response.body?.cancel().catch(() => undefined); return; }
    let status = '', text = '';
    try { const body = z.object({ error: z.object({ status: z.string().optional(), message: z.string().optional(),
      details: z.array(z.object({ errorCode: z.string().optional() }).loose()).optional() }).loose() }).parse(await response.json());
      status = body.error.status ?? ''; text = body.error.message ?? ''; if (body.error.details?.some(detail => detail.errorCode === 'UNREGISTERED')) status = 'UNREGISTERED';
      if (body.error.details?.some(detail => detail.errorCode === 'SENDER_ID_MISMATCH')) status = 'SENDER_ID_MISMATCH';
    } catch { /* The status code alone decides. */ }
    if (response.status === 401) { cached = undefined; throw new FcmFailure('retryable'); }
    if (response.status === 404 || status === 'UNREGISTERED' || status === 'NOT_FOUND') throw new FcmFailure('unregistered');
    if (status === 'SENDER_ID_MISMATCH') throw new FcmFailure('invalidToken');
    if (response.status === 400 && /registration token/i.test(text)) throw new FcmFailure('invalidToken');
    if (response.status === 429 || response.status === 503) throw new FcmFailure('retryable'); // Refused before processing.
    if (response.status >= 500) throw new FcmFailure('uncertain'); // An internal error may still have queued the message.
    throw new FcmFailure('invalid');
  };
}
