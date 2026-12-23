import { catalogueLineMinor } from '../catalog/cart-display';
import { t, type Locale } from '../i18n';
import 'server-only';
import { cartSchema, productOptionLabel, displayPrice, productHref, type CartLine } from '../catalog/model';
import { getProductById, legacyRead, productImage } from './catalog';
export async function readCart(lines: CartLine[], locale: Locale = 'en') {
  const parsed = cartSchema.parse(lines);
  return Promise.all(parsed.map(async line => {
    const product = await getProductById(line.id);
    return product ? { ...line, name: product.name, variantLabel: productOptionLabel(product), price: displayPrice(product),
      // Display only: the catalogue's former price when an active sale lowers it. Checkout recalculates everything.
      formerPrice: displayPrice(product) < product.price ? product.price : null, lineTotalMinor: catalogueLineMinor(displayPrice(product), line.quantity), stock: product.stock,
      image: productImage(product), href: productHref(product), available: product.stock >= line.quantity, reminderEligible: product.productType === 'general' && product.contentReviewed === true } :
      { ...line, name: t(locale,'cartUnavailableProduct'), variantLabel: '', price: null, formerPrice: null, lineTotalMinor: null, stock: 0, image: '/product-placeholder.svg', href: '/products', available: false, reminderEligible: false };
  }));
}
/** One read of the shop status and one per product, for "buy again". Answers in the order asked. */
export async function validateCartAdditions(lines: CartLine[], locale: Locale = 'en'): Promise<{ error: string | null; available: boolean[] }> {
  const parsed = cartSchema.parse(lines);
  const [status, products] = await Promise.all([legacyRead('/api/store/status'), Promise.all(parsed.map(line => getProductById(line.id)))]);
  if (!status || typeof status !== 'object' || !('status' in status) || status.status !== 'open') return { error: t(locale,'cartStoreClosed'), available: [] };
  return { error: null, available: parsed.map((line, index) => (products[index]?.stock ?? 0) >= line.quantity) };
}
export async function validateCartAddition(id: string, quantity: number, locale: Locale = 'en') {
  cartSchema.parse([{ id, quantity }]);
  const [product, status] = await Promise.all([getProductById(id), legacyRead('/api/store/status')]);
  if (!status || typeof status !== 'object' || !('status' in status) || status.status !== 'open') return t(locale,'cartStoreClosed');
  if (!product) return t(locale,'cartProductUnavailable');
  if (product.stock < quantity) return t(locale,'cartLowStock');
  return null;
}
