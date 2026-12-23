import { Breadcrumb } from './storefront';
import { StructuredData } from './structured-data';
import { PolicyDocument } from './policies/policy-document';
import { termsEnglish } from './policies/terms-en';
import { termsArabic } from './policies/terms-ar';
import { metadataFor } from '../lib/server/seo';
import { getWebEnvironment } from '../lib/server/env';
import { getLocale } from '../lib/server/i18n';
import { breadcrumbData, type Query } from '../lib/seo';
import { policyLastUpdated, policyPaths } from '../lib/policies';

/** Title, description and canonical for the terms page; shared by the per-request route and its cacheable twin. */
export function termsMetadata(query: Query = {}) {
  return metadataFor(
    'Terms of service',
    'The terms that apply when you browse this website or order from Al Mina Pharmacy in Ras Al Khaimah.',
    policyPaths.terms,
    query,
  );
}

export async function TermsPage() {
  const locale = await getLocale();
  const content = locale === 'ar' ? termsArabic() : termsEnglish();
  return <>
    <StructuredData data={breadcrumbData(getWebEnvironment().WEB_ORIGIN, [{ name: 'Home', path: '/' }, { name: 'Terms of service', path: policyPaths.terms }])} />
    <Breadcrumb title={content.title} />
    <PolicyDocument locale={locale} updated={policyLastUpdated} content={content} />
  </>;
}
