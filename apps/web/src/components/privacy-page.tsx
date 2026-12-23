import { Breadcrumb } from './storefront';
import { StructuredData } from './structured-data';
import { PolicyDocument } from './policies/policy-document';
import { privacyEnglish } from './policies/privacy-en';
import { privacyArabic } from './policies/privacy-ar';
import { metadataFor } from '../lib/server/seo';
import { getWebEnvironment } from '../lib/server/env';
import { getLocale } from '../lib/server/i18n';
import { breadcrumbData, type Query } from '../lib/seo';
import { privacyLastUpdated, policyPaths, type PrivacyFlags } from '../lib/policies';

/** Title, description and canonical for the privacy page; shared by the per-request route and its cacheable twin. */
export function privacyMetadata(query: Query = {}) {
  return metadataFor(
    'Privacy policy',
    'How Al Mina Pharmacy collects, uses and protects account, order and website information.',
    policyPaths.privacy,
    query,
  );
}

export async function PrivacyPage() {
  const locale = await getLocale();
  const env = getWebEnvironment();
  const flags: PrivacyFlags = {
    analytics: Boolean(env.POSTHOG_PROJECT_KEY), cookieless: env.POSTHOG_COOKIELESS_ENABLED, google: Boolean(env.GA4_MEASUREMENT_ID), consentMode: env.GA4_CONSENT_MODE,
    orderSource: env.ORDER_ATTRIBUTION_ENABLED, usageReports: env.COMMERCE_TELEMETRY_ENABLED, metaPixel: Boolean(env.META_PIXEL_ID), metaServer: env.META_SERVER_EVENTS_ENABLED,
    preferences: Boolean(env.POSTHOG_PROJECT_KEY || env.ORDER_ATTRIBUTION_ENABLED || env.COMMERCE_TELEMETRY_ENABLED),
  };
  const content = locale === 'ar' ? privacyArabic(flags) : privacyEnglish(flags);
  return <>
    <StructuredData data={breadcrumbData(getWebEnvironment().WEB_ORIGIN, [{ name: 'Home', path: '/' }, { name: 'Privacy policy', path: policyPaths.privacy }])} />
    <Breadcrumb title={content.title} />
    <PolicyDocument locale={locale} updated={privacyLastUpdated} content={content} />
  </>;
}
