import 'server-only';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { getProductByPublicId, resolveProduct } from './catalog';
import { productReplacement } from './product-replacements';
import { productHref, slugIdentity } from '../catalog/model';
/** The product, a permanent redirect to its replacement, or null. Metadata uses this form: a not-found thrown while building metadata
 *  leaves the server-rendered page empty, so the funnel on the missing page would only appear after scripts run. */
export const findProductRoute = cache(async (slug: string, shared = false) => {
  const product = await resolveProduct(slug, shared);
  if (product) return product;
  const id = slugIdentity(slug);
  const replacementId = id ? productReplacement(id) : undefined;
  const replacement = replacementId ? await getProductByPublicId(replacementId, shared) : null;
  // Never from a twin: a cached redirect carries a duplicated Location header, and a replaced product is not a listed address.
  if (replacement && !shared) permanentRedirect(productHref(replacement));
  return null;
});
export const resolveProductRoute = async (slug: string, shared = false) => (await findProductRoute(slug, shared)) ?? notFound();
