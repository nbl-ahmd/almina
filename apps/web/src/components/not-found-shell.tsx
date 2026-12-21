import '../app/(storefront)/storefront.css';
import '../app/(storefront)/storefront-pages.css';
import '../app/(storefront)/purchase-flow.css';
import '../app/(storefront)/storefront-chrome.css';
import '../app/(storefront)/storefront-system.css';
import { storefrontFontVariables } from '../lib/storefront-fonts';
import { getLocale } from '../lib/server/i18n';
import { Navigation, Footer } from './navigation';
import { ProductPhotoFallback } from './product-photo-fallback';
import { Analytics } from './analytics';
import { cookies } from 'next/headers';
import { getWebEnvironment } from '../lib/server/env';
import StorefrontNotFound from '../app/(storefront)/not-found';
export async function NotFoundShell() {
  const locale = await getLocale();
  const env = getWebEnvironment();
  const analytics = env.POSTHOG_PROJECT_KEY ? { key: env.POSTHOG_PROJECT_KEY, host: env.POSTHOG_HOST, cookieless: env.POSTHOG_COOKIELESS_ENABLED, ga4: env.GA4_MEASUREMENT_ID, ga4Advanced: env.GA4_CONSENT_MODE === 'advanced', meta: env.META_PIXEL_ID, metaServer: env.META_SERVER_EVENTS_ENABLED } : undefined;
  // Same guest hint the storefront layout renders: without it the page asks the API for a session that cannot exist and logs a 401.
  const session = (await cookies()).has(env.APP_ENV === 'development' ? 'almina_customer' : '__Host-almina_customer');
  return <div data-customer-session={session ? '1' : '0'} className={`storefront-shell ${storefrontFontVariables}`} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}><ProductPhotoFallback /><Navigation locale={locale} /><main id="main-content"><StorefrontNotFound /></main><Footer locale={locale} />{analytics ? <Analytics config={analytics} locale={locale} orderSource={env.ORDER_ATTRIBUTION_ENABLED} searchReports={env.COMMERCE_TELEMETRY_ENABLED} /> : null}</div>;
}
