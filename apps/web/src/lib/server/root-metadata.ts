import 'server-only';
import type { Metadata } from 'next';
import { getWebEnvironment } from './env';
import { siteDescription, siteName } from '../seo';
/** Site-wide metadata shared by every root layout (each route group has its own root since the public cached group was added). */
export function rootMetadata(): Metadata {
  const env = getWebEnvironment();
  return { metadataBase: new URL(env.WEB_ORIGIN),
    title: { default: siteName, template: `%s | ${siteName}` }, description: siteDescription, manifest: '/manifest.json',
    ...(env.GOOGLE_SITE_VERIFICATION ? { verification: { google: env.GOOGLE_SITE_VERIFICATION } } : {}),
    icons: { icon: [{ url: '/favicon.ico' }, { url: '/favicon-32x32.png', sizes: '32x32' }, { url: '/favicon-16x16.png', sizes: '16x16' }], apple: '/apple-touch-icon.png' },
    robots: { index: false, follow: env.APP_ENV === 'production' } };
}
