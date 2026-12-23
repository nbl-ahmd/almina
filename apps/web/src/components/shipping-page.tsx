import { Breadcrumb } from './storefront';
import { StructuredData } from './structured-data';
import { PolicyDocument } from './policies/policy-document';
import { shippingEnglish } from './policies/shipping-en';
import { shippingArabic } from './policies/shipping-ar';
import { getShippingPolicy, getShippingPolicyStrict } from '../lib/server/growth';
import { metadataFor } from '../lib/server/seo';
import { getWebEnvironment } from '../lib/server/env';
import { getLocale } from '../lib/server/i18n';
import { breadcrumbData, type Query } from '../lib/seo';
import { policyLastUpdated, policyPaths } from '../lib/policies';

/** Title, description and canonical for the shipping page; shared by the per-request route and its cacheable twin. */
export function shippingMetadata(query: Query = {}) {
  return metadataFor(
    'Delivery and shipping',
    'Delivery areas, current charges, free-delivery thresholds and order handling for Al Mina Pharmacy in Ras Al Khaimah.',
    policyPaths.shipping,
    query,
  );
}

export async function ShippingPage({ strict = false }: { strict?: boolean } = {}) {
  const locale = await getLocale();
  const policy = await (strict ? getShippingPolicyStrict() : getShippingPolicy());
  const content = locale === 'ar' ? shippingArabic(policy) : shippingEnglish(policy);
  return <>
    <StructuredData data={breadcrumbData(getWebEnvironment().WEB_ORIGIN, [{ name: 'Home', path: '/' }, { name: 'Delivery and shipping', path: policyPaths.shipping }])} />
    <Breadcrumb title={content.title} />
    <PolicyDocument locale={locale} updated={policyLastUpdated} content={content} />
  </>;
}
