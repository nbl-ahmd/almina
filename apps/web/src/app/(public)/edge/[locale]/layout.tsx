import '../../../globals.css';
import { notFound } from 'next/navigation';
import type { Viewport } from 'next';
import type { ReactNode } from 'react';
import { StorefrontShell } from '../../../../components/storefront-shell';
import { rootMetadata } from '../../../../lib/server/root-metadata';
import { parseLocale } from '../../../../lib/i18n';
export const generateMetadata = rootMetadata;
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };
// Nothing is built ahead: a build-time render could bake in an unreachable catalogue API (empty menu) for the whole revalidate window.
// Each locale renders once from live data on its first request, then the cache serves it.
export function generateStaticParams() { return []; }
/** Root layout of the cacheable public pages. It never reads cookies or headers: the locale is the path parameter (chosen by the
 *  proxy from the language cookie), there is no nonce and no session hint. Anything personal loads on the client. */
export default async function PublicRootLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (raw !== 'en' && raw !== 'ar') notFound();
  const locale = parseLocale(raw);
  return <html lang={locale}><body id="top"><StorefrontShell locale={locale} strict>{children}</StorefrontShell></body></html>;
}
