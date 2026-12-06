/** `almina_cs=1` says "this browser has a customer session". It is readable by scripts on purpose (shared, cacheable pages cannot render
 *  the session hint, so the browser reads it) and carries no credential: the real session cookie stays httpOnly. The server sets it when the
 *  session is created or proven and clears it at sign-out or when the API says the session is gone. */
export const sessionHintCookie = 'almina_cs';
export function sessionHintOptions(development: boolean) {
  return { httpOnly: false, secure: !development, sameSite: 'lax' as const, path: '/' };
}
