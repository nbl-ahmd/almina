/** The script-src directive. A per-request page carries a nonce and 'strict-dynamic', so the scripts its loaders add (Google Analytics,
 *  the Google store widget) may come from any host. A shared page has neither, so it must name the hosts of the scripts it loads.
 *  `hosts` is used only without a nonce: Google Tag Manager when analytics is on, Google's script hosts on the pages that load its widget. */
export function scriptPolicy(nonce: string | null, development: boolean, hosts: readonly string[] = []): string {
  const unsafeEval = development ? " 'unsafe-eval'" : '';
  return nonce ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${unsafeEval}` : `script-src 'self' 'unsafe-inline'${hosts.length ? ` ${hosts.join(' ')}` : ''}${unsafeEval}`;
}
