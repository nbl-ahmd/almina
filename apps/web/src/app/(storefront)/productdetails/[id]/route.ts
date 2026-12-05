import { NextResponse } from 'next/server';
import { getProductByPublicId } from '../../../../lib/server/catalog';
import { productHref } from '../../../../lib/catalog/model';
import { getWebEnvironment } from '../../../../lib/server/env';
import { isReassignedLegacyId } from '../../../../lib/catalog/legacy-ids';
import { productReplacement } from '../../../../lib/server/product-replacements';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const replacement = productReplacement(id);
    // An old address for a reused number may only follow a reviewed replacement.
    const product = (isReassignedLegacyId(id) ? null : await getProductByPublicId(id)) ?? (replacement ? await getProductByPublicId(replacement) : null);
    if (!product) return new Response('Product not found', { status: 404 });
    const url = new URL(productHref(product), getWebEnvironment().WEB_ORIGIN);
    url.search = new URL(request.url).search;
    return NextResponse.redirect(url, { status: getWebEnvironment().STOREFRONT_REDIRECTS_VERIFIED ? 308 : 307, headers: { 'Cache-Control': 'no-store' } });
  } catch { return new Response('Catalog temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
