import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import type { Viewport } from 'next';
import { DynamicRoot } from '../../components/dynamic-root';
import { StorefrontShell } from '../../components/storefront-shell';
import { getWebEnvironment } from '../../lib/server/env';
import { getLocale } from '../../lib/server/i18n';
import { rootMetadata } from '../../lib/server/root-metadata';
import '../globals.css';
export const generateMetadata = rootMetadata;
// viewport-fit=cover lets the installed app read real safe-area insets, which the fixed bottom bars already pad for.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };
export default async function StorefrontLayout({ children }: { children: ReactNode }) {
 const env = getWebEnvironment();
 const [locale, jar, requestHeaders] = await Promise.all([getLocale(), cookies(), headers()]);
 const session = jar.has(env.APP_ENV === 'development' ? 'almina_customer' : '__Host-almina_customer');
 return <DynamicRoot><StorefrontShell locale={locale} session={session} nonce={requestHeaders.get('x-nonce') ?? undefined}>{children}</StorefrontShell></DynamicRoot>;
}
