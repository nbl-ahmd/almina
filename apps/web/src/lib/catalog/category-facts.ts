import { displayPrice, money, type Product } from './model';

/** Facts about a category listing, from the products its first page already shows: how many are in stock, the brands that
 *  carry most of them and the current price range. Nothing about what a product does, and nothing a later page could
 *  contradict: when there is another page (a full first page), the count is "30+" and no price range is given. */
const first = 30;
const brandOf = (product: Product) => (product.brand?.trim() || product.familyBrand?.trim() || '');
/** The brands with the most in-stock products here, most first, ties alphabetical. */
export function leadingBrands(products: Product[], limit = 3) {
  const counts = new Map<string, number>();
  for (const product of products) {
    const brand = brandOf(product);
    if (brand && product.stock > 0) counts.set(brand, (counts.get(brand) ?? 0) + 1);
  }
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, limit).map(([name]) => name);
}
const englishList = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const arabicList = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join('، ')} و${items.at(-1)}`;

/** The on-page intro for a category listing, or null when the first page has nothing in stock to describe.
 *  `name` is the category's name in `locale`; `hasNext` says the listing continues on another page. */
export function categoryFacts(name: string, products: Product[], hasNext: boolean, locale: 'en' | 'ar' = 'en') {
  const live = products.filter(product => product.stock > 0);
  if (!live.length) return null;
  const brands = leadingBrands(live);
  const prices = hasNext ? [] : live.map(displayPrice).filter(value => value > 0);
  const low = Math.min(...prices), high = Math.max(...prices);
  if (locale === 'ar') {
    const parts = [hasNext
      ? `${first}+ منتجًا من ${name} في صيدلية الميناء برأس الخيمة${brands.length ? `، من علامات منها ${arabicList(brands)}` : ''}.`
      : `${live.length} ${live.length === 1 ? 'منتج متوفر' : 'منتجات متوفرة'} من ${name} في صيدلية الميناء برأس الخيمة${brands.length ? `، من ${arabicList(brands)}` : ''}.`];
    // The Arabic dirham sign already ends in a full stop, so these sentences add none of their own.
    if (prices.length) parts.push(low === high ? `السعر الحالي ${money(low, 'ar')}` : `تتراوح الأسعار الحالية بين ${money(low, 'ar')} و${money(high, 'ar')}`);
    parts.push('تعرض صفحة كل منتج السعر وحجم العبوة والتوفر، وتُؤكَّد رسوم التوصيل والإجمالي النهائي عند إتمام الطلب.');
    return parts.join(' ');
  }
  // "in Vitamins", not "vitamins products": category names are often plural, and their casing is kept.
  const parts = [hasNext
    ? `Shop ${first}+ products in ${name} at Al Mina Pharmacy in Ras Al Khaimah${brands.length ? `, from brands including ${englishList(brands)}` : ''}.`
    : `Al Mina Pharmacy in Ras Al Khaimah has ${live.length} ${live.length === 1 ? 'product' : 'products'} in stock in ${name}${brands.length ? `, from ${englishList(brands)}` : ''}.`];
  if (prices.length) parts.push(low === high ? `The current price is ${money(low)}.` : `Current prices range from ${money(low)} to ${money(high)}.`);
  parts.push('Each product page shows its pack size, current price and availability. We deliver across the UAE; the delivery charge and final total are confirmed at checkout.');
  return parts.join(' ');
}

/** The search-result description: brands, not prices, so a stored snippet never shows an out-of-date AED figure.
 *  Falls back to `fallback` when no brand is known or the sentence would run past what a search result shows. */
export function categoryDescription(name: string, products: Product[], fallback: string) {
  const brands = leadingBrands(products.filter(product => product.stock > 0));
  if (!brands.length) return fallback;
  for (let count = brands.length; count > 0; count--) {
    const text = `Shop ${name} from ${englishList(brands.slice(0, count))} at Al Mina Pharmacy, Ras Al Khaimah, with UAE delivery. Compare prices and pack sizes.`;
    if (text.length <= 155) return text;
  }
  return fallback;
}
