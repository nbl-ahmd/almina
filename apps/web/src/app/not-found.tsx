import './(storefront)/storefront.css';
import './(storefront)/storefront-pages.css';
import './(storefront)/purchase-flow.css';
import './(storefront)/storefront-chrome.css';
import './(storefront)/storefront-system.css';
import { storefrontFontVariables } from '../lib/storefront-fonts';
import { getLocale } from '../lib/server/i18n';
import { Navigation, Footer } from '../components/navigation';
import { ProductPhotoFallback } from '../components/product-photo-fallback';
import { Analytics } from '../components/analytics';
import { cookies } from 'next/headers';
import { getWebEnvironment } from '../lib/server/env';
import StorefrontNotFound from './(storefront)/not-found';
export default async function NotFound() {
  const locale = await getLocale();
  const env = getWebEnvironment();
  const analytics = env.POSTHOG_PROJECT_KEY ? { key: env.POSTHOG_PROJECT_KEY, host: env.POSTHOG_HOST, cookieless: env.POSTHOG_COOKIELESS_ENABLED, ga4: env.GA4_MEASUREMENT_ID } : undefined;
  // Same guest hint the storefront layout renders: without it the page asks the API for a session that cannot exist and logs a 401.
  const session = (await cookies()).has(env.APP_ENV === 'development' ? 'almina_customer' : '__Host-almina_customer');
  return <div data-customer-session={session ? '1' : '0'} className={`storefront-shell ${storefrontFontVariables}`} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}><ProductPhotoFallback /><Navigation locale={locale} /><main id="main-content"><StorefrontNotFound /></main><Footer locale={locale} />{analytics ? <Analytics config={analytics} locale={locale} orderSource={env.ORDER_ATTRIBUTION_ENABLED} searchReports={env.COMMERCE_TELEMETRY_ENABLED} /> : null}</div>;
}
