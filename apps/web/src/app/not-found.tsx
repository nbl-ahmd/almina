import './(storefront)/storefront.css';
import './(storefront)/storefront-pages.css';
import './(storefront)/purchase-flow.css';
import './(storefront)/storefront-chrome.css';
import './(storefront)/storefront-system.css';
import { storefrontFontVariables } from '../lib/storefront-fonts';
import { getLocale } from '../lib/server/i18n';
import { Navigation, Footer } from '../components/navigation';
import { Analytics } from '../components/analytics';
import { getWebEnvironment } from '../lib/server/env';
import StorefrontNotFound from './(storefront)/not-found';
export default async function NotFound() {
  const locale = await getLocale();
  const env = getWebEnvironment();
  const analytics = env.POSTHOG_PROJECT_KEY ? { key: env.POSTHOG_PROJECT_KEY, host: env.POSTHOG_HOST, cookieless: env.POSTHOG_COOKIELESS_ENABLED, ga4: env.GA4_MEASUREMENT_ID } : undefined;
  return <div className={`storefront-shell ${storefrontFontVariables}`} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}><Navigation locale={locale} /><main id="main-content"><StorefrontNotFound /></main><Footer locale={locale} />{analytics ? <Analytics config={analytics} locale={locale} orderSource={env.ORDER_ATTRIBUTION_ENABLED} searchReports={env.COMMERCE_TELEMETRY_ENABLED} /> : null}</div>;
}
