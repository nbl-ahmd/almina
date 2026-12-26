/** Sends server faults to PostHog error tracking. Nothing about a visitor is sent: no message (it can quote what a person typed), address,
 *  query, body, header, IP or account. Only the kind of error, where in our code it happened, and a route with its identifiers removed.
 *  Reporting is best effort: it never throws, never waits for a reply for long, and stops itself during a storm of errors. */
type Fields = { code?: string | undefined; route?: string | undefined; method?: string | undefined; status?: number | undefined; digest?: string | undefined };
type Frame = { platform: 'custom'; lang: 'javascript'; filename: string; function: string; lineno: number; colno: number; in_app: boolean; resolved: true };
export type ErrorReporter = { error(error: unknown, fields?: Fields): Promise<void>; refusal(fields: Fields): Promise<void> };

const word = (value: unknown, pattern: RegExp) => typeof value === 'string' && pattern.test(value) ? value : undefined;

/** `/admin/orders/64f…/receipt` becomes `/admin/orders/:id/receipt`. Anything that is not a plain known word is an identifier. */
export function safeRoute(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/')) return undefined;
  const parts = value.split(/[?#]/)[0]!.split('/').filter(Boolean).slice(0, 10);
  return '/' + parts.map(part => /^(v\d|[a-z]{1,30}(-[a-z]{1,30}){0,3}|\[{1,2}[.a-zA-Z]{1,30}\]{1,2}|\([a-z]{1,30}\))$/.test(part) ? part : ':id').join('/');
}

/** Function names, file names and line numbers from the stack. The first lines, which repeat the message, are never read. */
export function safeFrames(error: unknown): Frame[] {
  const stack = error instanceof Error && typeof error.stack === 'string' ? error.stack : '';
  return stack.split('\n').flatMap(line => {
    const match = /^\s+at (?:(?:async )?([\w$.<>[\] ]{1,100}) \()?(?:file:\/\/)?([^\s()]{1,400}?):(\d{1,7}):(\d{1,7})\)?$/.exec(line);
    if (!match) return [];
    const path = match[2]!, inApp = !/node_modules|^node:/.test(path);
    return [{ platform: 'custom' as const, lang: 'javascript' as const, filename: path.split('/').slice(-3).join('/'), function: match[1] ?? '?', lineno: Number(match[3]), colno: Number(match[4]), in_app: inApp, resolved: true as const }];
  }).slice(0, 30).reverse();
}

export function createErrorReporter(options: { key?: string | undefined; host?: string | undefined; service: 'api' | 'web'; environment: string;
  send?: typeof fetch; now?: () => number; perMinute?: number }): ErrorReporter {
  const key = word(options.key, /^phc_[A-Za-z0-9]{20,100}$/);
  const host = word(options.host ?? 'https://eu.i.posthog.com', /^https:\/\/[a-z0-9.-]+$/);
  const now = options.now ?? Date.now, limit = options.perMinute ?? 30;
  let minute = 0, sent = 0;
  async function capture(event: string, properties: Record<string, unknown>, fields: Fields) {
    if (!key || !host) return;
    try {
      const current = Math.floor(now() / 60000);
      if (current !== minute) { minute = current; sent = 0; }
      if (++sent > limit) return;
      const route = safeRoute(fields.route), code = word(fields.code, /^[A-Za-z0-9_.-]{1,60}$/), digest = word(fields.digest, /^[A-Za-z0-9_@.-]{1,60}$/);
      await (options.send ?? fetch)(`${host}/i/v0/e/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(3000),
        body: JSON.stringify({ api_key: key, event, distinct_id: `server-${options.service}`, timestamp: new Date(now()).toISOString(), properties: {
          $process_person_profile: false, $geoip_disable: true, $lib: 'almina-server', service: options.service, environment: options.environment,
          ...(route ? { route } : {}), ...(code ? { error_code: code } : {}), ...(digest ? { digest } : {}),
          ...(word(fields.method, /^[A-Z]{3,7}$/) ? { method: fields.method } : {}), ...(Number.isInteger(fields.status) ? { status: fields.status } : {}), ...properties } }) });
    } catch { /* Reporting a fault must never cause another. */ }
  }
  return {
    error(error, fields = {}) {
      const type = word(error instanceof Error ? error.name : undefined, /^[A-Za-z]{1,60}$/) ?? 'Error', frames = safeFrames(error);
      const code = fields.code ?? (error && typeof error === 'object' && 'code' in error ? String(error.code) : undefined);
      const place = [word(code, /^[A-Za-z0-9_.-]{1,60}$/), safeRoute(fields.route)].filter(Boolean).join(' at ');
      return capture('$exception', { $exception_level: 'error', $exception_list: [{ type, value: place || `${options.service} fault`, mechanism: { handled: true, synthetic: false },
        ...(frames.length ? { stacktrace: { type: 'resolved', frames } } : {}) }] }, { ...fields, code });
    },
    /** A checkout or coupon the server turned down: the reason, never who or what was in the basket. */
    refusal: fields => capture('server_refusal', {}, fields),
  };
}
