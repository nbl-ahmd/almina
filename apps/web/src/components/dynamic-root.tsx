import { connection } from 'next/server';
import { getLocale } from '../lib/server/i18n';
import type { ReactNode } from 'react';
/** Root document for every per-request surface (storefront shell, admin, wholesale, 404). Each route group mounts it as its own
 *  root layout; the cacheable public group has a separate root that never reads the request. */
export async function DynamicRoot({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  await connection(); // Fresh nonce per render; these pages must never be shared from a cache.
  const lang = admin ? 'en' : await getLocale();
  return <html lang={lang}><body id="top">{children}</body></html>;
}
