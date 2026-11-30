import { accountErrorMessage } from './errors';
import { setSessionHint } from './session-hint';

export class AccountRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export async function accountRequest(action: string, body?: unknown) {
  const response = await fetch('/api/customer/' + action, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    let code: string | undefined;
    try { const value: unknown = await response.json();
      if (value && typeof value === 'object' && 'error' in value && value.error && typeof value.error === 'object' && 'code' in value.error && typeof value.error.code === 'string') code = value.error.code;
    } catch { /* Gateway errors may be plain responses; use a safe local message. */ }
    throw new AccountRequestError(response.status, accountErrorMessage(response.status, action, code));
  }
  if (action === 'verify' || action === 'google') setSessionHint(true);
  if (action === 'logout') setSessionHint(false);
  return response.status === 204 ? null : (await response.json() as { data: unknown }).data;
}
