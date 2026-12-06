import {cookies, headers} from 'next/headers';
import {GoogleMerchantWidget} from '../../components/google-merchant-widget';
import {ProductPhotoFallback} from '../../components/product-photo-fallback';
import {Analytics} from '../../components/analytics';
import {googleCommerceConfiguration} from '../../lib/google/commerce';
import { Suspense, type ReactNode } from 'react';
import type { Viewport } from 'next';
import { Navigation, Footer } from '../../components/navigation';
import { ShopToaster } from '../../components/shop-toaster';
import { CartBar } from '../../components/cart-bar';
import { OrderSourceCapture } from '../../components/order-source-capture';
import { OfferPopupFeed } from '../../components/offer-popup-feed';
import { StructuredData } from '../../components/structured-data';
import { organizationData, websiteData } from '../../lib/seo';
import { getWebEnvironment } from '../../lib/server/env';
import { getPharmacyProfile } from '../../lib/server/growth';
import { getLocale } from '../../lib/server/i18n';
import { isRtl } from '../../lib/i18n';
import './storefront.css';
import './storefront-pages.css';
import './purchase-flow.css';
import './storefront-chrome.css';
import './storefront-system.css';
import './home-sections.css';
import { storefrontFontVariables } from '../../lib/storefront-fonts';
// viewport-fit=cover lets the installed app read real safe-area insets, which the fixed bottom bars already pad for.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };
export default async function StorefrontLayout({ children }: { children: ReactNode }) {
 const env = getWebEnvironment();
 const [locale, profile] = await Promise.all([getLocale(), getPharmacyProfile().catch(() => null)]);
 const analytics = env.POSTHOG_PROJECT_KEY ? { key: env.POSTHOG_PROJECT_KEY, host: env.POSTHOG_HOST, cookieless: env.POSTHOG_COOKIELESS_ENABLED, ga4: env.GA4_MEASUREMENT_ID } : undefined;
 const session = (await cookies()).has(env.APP_ENV === 'development' ? 'almina_customer' : '__Host-almina_customer');
 return <div lang={locale} dir={isRtl(locale) ? 'rtl' : 'ltr'} data-customer-session={session ? '1' : '0'} className={`storefront-shell ${storefrontFontVariables}`}>{env.CLOUDINARY_CLOUD_NAME ? <link rel="preconnect" href="https://res.cloudinary.com" /> : null}<StructuredData data={organizationData(env.WEB_ORIGIN, profile)} /><StructuredData data={websiteData(env.WEB_ORIGIN)} /><GoogleMerchantWidget config={googleCommerceConfiguration(process.env)} nonce={(await headers()).get('x-nonce')??undefined} /><ProductPhotoFallback /><Navigation locale={locale} /><main id="main-content" tabIndex={-1}>{children}</main><CartBar locale={locale} cloudName={env.CLOUDINARY_CLOUD_NAME} /><ShopToaster rtl={isRtl(locale)} /><Suspense fallback={null}><OfferPopupFeed locale={locale} /></Suspense><Footer telemetryEnabled={env.COMMERCE_TELEMETRY_ENABLED} analytics={analytics && { cookieless: analytics.cookieless }} orderSource={env.ORDER_ATTRIBUTION_ENABLED} locale={locale} />{analytics ? <Analytics config={analytics} locale={locale} orderSource={env.ORDER_ATTRIBUTION_ENABLED} searchReports={env.COMMERCE_TELEMETRY_ENABLED} /> : null}{env.ORDER_ATTRIBUTION_ENABLED ? <OrderSourceCapture /> : null}</div>;
}
