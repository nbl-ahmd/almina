type ReadOptions = { fetcher?: typeof fetch; pauseMs?: number; now?: () => number };

/** A failure this fast is a dropped connection or a gateway answer. A slower one already used its share of the wait. */
const quickFailureMs = 2000;
const gatewayStatuses = new Set([502, 503, 504]);
const timedOut = (error: unknown) => error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');

/** One extra attempt for a GET that failed at once: a reused connection the API had already closed, or a 502, 503 or 504
 *  while it restarts. Timeouts, other statuses and writes are never repeated, so a slow API is not asked twice and the
 *  longest wait stays about one timeout. Each attempt is a live request under the caller's own cache policy. */
export async function fetchRead(url: string | URL, init: RequestInit, timeoutMs: number, options: ReadOptions = {}): Promise<Response> {
  const { fetcher = fetch, pauseMs = 300, now = Date.now } = options;
  const attempt = () => fetcher(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (init.method && init.method !== 'GET') return attempt();
  const started = now();
  try {
    const response = await attempt();
    if (!gatewayStatuses.has(response.status) || now() - started >= quickFailureMs) return response;
    await response.body?.cancel();
  } catch (error) {
    if (timedOut(error) || now() - started >= quickFailureMs) throw error;
  }
  await new Promise(resolve => setTimeout(resolve, pauseMs));
  return attempt();
}
