import { createHash } from 'node:crypto';

const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/** A guide page carries its stylesheet, one small script and its structured data inline. Instead of the storefront's per-request nonce
 *  (a page that is the same for everyone cannot have one), the policy allows exactly those inline blocks by their hash, and nothing else.
 *  JSON-LD blocks are data, not script, so the browser never runs them. */
export function guidePolicy(html: string, production: boolean) {
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(match => hash(match[1]!));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => hash(match[1]!));
  return [
    "default-src 'none'",
    `style-src ${styles.length ? styles.join(' ') : "'none'"}`,
    `script-src ${scripts.length ? scripts.join(' ') : "'none'"}`,
    "img-src 'self' data:", "font-src 'self'", "connect-src 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-ancestors 'none'",
    ...(production ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
