import { catalogContentTags } from '../catalog/cache-policy';
import { catalogueVisibilityResultSchema, productLiveSchema } from '@almina/contracts';
import { adminBodyLimit } from './upload-limits';
export function catalogMutationTags(method: string, path: string): string[] {
  if (!['POST', 'PUT', 'DELETE'].includes(method)) return [];
  // Hiding a category also changes which products browse lists show.
  if (/^category(?:\/(?:disable\/)?[a-f0-9]{24})?$/i.test(path)) return [catalogContentTags.categories, catalogContentTags.products];
  if (/^banners(?:\/[a-f0-9]{24})?$/i.test(path)) return [catalogContentTags.banners];
  if (['batch', 'recovery/commit'].includes(path)) return [catalogContentTags.categories, catalogContentTags.products];
  // The hierarchy can rename, move and hide what browse pages list.
  if (/^taxonomy\//i.test(path)) return [catalogContentTags.categories, catalogContentTags.products];
  // A direct artwork upload may have saved a banner or a category.
  // Main category and subcategory pictures are artwork too, and share the categories tag.
  if (path === 'media/artwork/commit') return [catalogContentTags.categories, catalogContentTags.banners];
  // Cancelling or editing an order moves stock.
  if (/^orders\/(?:(?:cancel|edit)\/)?[a-f0-9]{24}$/i.test(path)) return [catalogContentTags.products];
  // Anything staff change about products shows on browse lists at once.
  if (/^(?:products(?:\/(?:visibility|type|pharmacy\/availability|(?:publish|live)\/[a-f0-9]{24}|[a-f0-9]{24}))?|media\/products\/[a-f0-9]{24}(?:\/commit)?|catalog-import\/(?:commit|rollback)|products\/(?:enrichment\/apply|gtin-from-barcode))$/i.test(path)) return [catalogContentTags.products];
  return [];
}
/** The website can be live before an API that knows `products/live/:id`, which then answers "not found". The older publish address
 *  only flips, so it is never used instead: the several-products address sets a state and exists on every API in use. Its rules for
 *  going live are stricter, so at worst a product is refused, never switched the wrong way. */
export async function liveSwitchFallback(send: (path: string, init: RequestInit) => Promise<Response>, method: string, path: string, body: Buffer | undefined): Promise<Response | null> {
  const id = method === 'PUT' ? /^products\/live\/([a-f0-9]{24})$/i.exec(path)?.[1] : undefined;
  if (!id) return null;
  let raw: unknown; try { raw = JSON.parse(String(body)); } catch { raw = null; }
  const wanted = productLiveSchema.safeParse(raw);
  if (!wanted.success) return Response.json({}, { status: 400 });
  const { live } = wanted.data;
  const result = await send('products/visibility', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: [id], live }) });
  if (!result.ok) return result;
  const outcome = catalogueVisibilityResultSchema.parse(await result.json()).results[0];
  if (outcome?.ok) return Response.json({ id, live, changed: outcome.changed });
  return outcome?.reason === 'Product not found.' ? Response.json({}, { status: 404 }) : Response.json(live ? { code: 'CATALOG_REVIEW_REQUIRED' } : {}, { status: 409 });
}
export class GatewayBodyTooLarge extends Error {}
export async function readAdminBody(request: Request): Promise<Buffer<ArrayBuffer> | undefined> {
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > adminBodyLimit)) throw new GatewayBodyTooLarge();
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const item = await reader.read();
    if (item.done) break;
    length += item.value.length;
    if (length > adminBodyLimit) { await reader.cancel(); throw new GatewayBodyTooLarge(); }
    chunks.push(item.value);
  }
  return Buffer.concat(chunks);
}

// Only this reviewed product error crosses the gateway. Never forward upstream messages.
export function isProductFamilyConflict(path: string, method: string, status: number, body: unknown) {
  return status === 409 && ['POST','PUT'].includes(method) && /^products(?:\/[a-f0-9]{24})?$/i.test(path)
    && !!body && typeof body === 'object' && 'code' in body && body.code === 'PRODUCT_FAMILY_CONFLICT';
}
