import {GoogleMerchantWidget} from './google-merchant-widget';
import {ProductPhotoFallback} from './product-photo-fallback';
import {Analytics} from './analytics';
import {googleCommerceConfiguration} from '../lib/google/commerce';
import { Suspense, type ReactNode } from 'react';
import { Navigation, Footer } from './navigation';
import { ShopToaster } from './shop-toaster';
import { CartBar } from './cart-bar';
import { OrderSourceCapture } from './order-source-capture';
import { OfferPopupFeed } from './offer-popup-feed';
import { JsonLd } from './structured-data';
import { organizationData, websiteData } from '../lib/seo';
import { getWebEnvironment } from '../lib/server/env';
import { getPharmacyProfile } from '../lib/server/growth';
import type { Locale } from '../lib/i18n';
import { isRtl } from '../lib/i18n';
import '../app/(storefront)/storefront.css';
import '../app/(storefront)/storefront-pages.css';
import '../app/(storefront)/purchase-flow.css';
import '../app/(storefront)/storefront-chrome.css';
import '../app/(storefront)/storefront-system.css';
import '../app/(storefront)/home-sections.css';
import { storefrontFontVariables } from '../lib/storefront-fonts';
/** The storefront chrome shared by the per-request layout and the cacheable public layout.
 *  `session` is the customer-session hint ('0' guest, '1' signed in); the public layout omits it because a shared page cannot know.
 *  `nonce` is passed only by per-request layouts. `strict` (cacheable pages) makes a failed catalogue read fail the render
 *  so a cached copy is never built from fallback data. */
export async function StorefrontShell({ children, locale, session, nonce, strict = false }: { children: ReactNode; locale: Locale; session?: boolean; nonce?: string | undefined; strict?: boolean }) {
 const env = getWebEnvironment();
 const profile = strict ? await getPharmacyProfile() : await getPharmacyProfile().catch(() => null);
 const analytics = env.POSTHOG_PROJECT_KEY ? { key: env.POSTHOG_PROJECT_KEY, host: env.POSTHOG_HOST, cookieless: env.POSTHOG_COOKIELESS_ENABLED, ga4: env.GA4_MEASUREMENT_ID, ga4Advanced: env.GA4_CONSENT_MODE === 'advanced', meta: env.META_PIXEL_ID, metaServer: env.META_SERVER_EVENTS_ENABLED } : undefined;
 return <div lang={locale} dir={isRtl(locale) ? 'rtl' : 'ltr'} {...(session === undefined ? {} : { 'data-customer-session': session ? '1' : '0' })} className={`storefront-shell ${storefrontFontVariables}`}>{env.CLOUDINARY_CLOUD_NAME ? <link rel="preconnect" href="https://res.cloudinary.com" /> : null}<JsonLd nonce={nonce} data={organizationData(env.WEB_ORIGIN, profile)} /><JsonLd nonce={nonce} data={websiteData(env.WEB_ORIGIN)} /><GoogleMerchantWidget config={googleCommerceConfiguration(process.env)} nonce={nonce} /><ProductPhotoFallback /><Navigation locale={locale} strict={strict} /><main id="main-content" tabIndex={-1}>{children}</main><CartBar locale={locale} cloudName={env.CLOUDINARY_CLOUD_NAME} /><ShopToaster rtl={isRtl(locale)} /><Suspense fallback={null}><OfferPopupFeed locale={locale} strict={strict} /></Suspense><Footer telemetryEnabled={env.COMMERCE_TELEMETRY_ENABLED} analytics={analytics && { cookieless: analytics.cookieless, ga4: analytics.ga4, ga4Advanced: analytics.ga4Advanced, ads: Boolean(analytics.meta) }} orderSource={env.ORDER_ATTRIBUTION_ENABLED} locale={locale} />{analytics ? <Analytics config={analytics} locale={locale} orderSource={env.ORDER_ATTRIBUTION_ENABLED} searchReports={env.COMMERCE_TELEMETRY_ENABLED} /> : null}{env.ORDER_ATTRIBUTION_ENABLED ? <OrderSourceCapture /> : null}</div>;
}
