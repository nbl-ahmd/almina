import { headers } from 'next/headers';
import { locale as pathLocale } from 'next/root-params';
import { serializeJsonLd } from '../lib/seo';
/** JSON-LD without any request access, for cacheable pages (their CSP allows inline scripts) and for layouts that already hold the nonce. */
export function JsonLd({ data, nonce }: { data: unknown; nonce?: string | undefined }) {
  return <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
/** JSON-LD for per-request pages: carries the response nonce. */
export async function StructuredData({ data }: { data: unknown }) {
  // Cacheable twins (their path carries the language) have no nonce and must not read the request.
  if (await pathLocale()) return <JsonLd data={data} />;
  return <JsonLd data={data} nonce={(await headers()).get('x-nonce') ?? undefined} />;
}
