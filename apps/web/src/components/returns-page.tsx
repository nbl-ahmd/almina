import { Breadcrumb } from './storefront';
import { StructuredData } from './structured-data';
import { PolicyDocument } from './policies/policy-document';
import { returnsEnglish } from './policies/returns-en';
import { returnsArabic } from './policies/returns-ar';
import { metadataFor } from '../lib/server/seo';
import { getWebEnvironment } from '../lib/server/env';
import { getLocale } from '../lib/server/i18n';
import { breadcrumbData, type Query } from '../lib/seo';
import { merchantReturns, policyLastUpdated, policyPaths } from '../lib/policies';

/** Title, description and canonical for the returns page; shared by the per-request route and its cacheable twin. */
export function returnsMetadata(query: Query = {}) {
  return metadataFor(
    'Returns and refunds',
    `How to return or exchange an eligible product, report a damaged order, or request a refund from Al Mina Pharmacy within ${merchantReturns.days} days.`,
    policyPaths.returns,
    query,
  );
}

export async function ReturnsPage() {
  const locale = await getLocale();
  const content = locale === 'ar' ? returnsArabic() : returnsEnglish();
  return <>
    <StructuredData data={breadcrumbData(getWebEnvironment().WEB_ORIGIN, [{ name: 'Home', path: '/' }, { name: 'Returns and refunds', path: policyPaths.returns }])} />
    <Breadcrumb title={content.title} />
    <PolicyDocument locale={locale} updated={policyLastUpdated} content={content} />
  </>;
}
