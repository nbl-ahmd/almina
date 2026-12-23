import { AssistCard } from './assist-card';
import { richTextToPlain } from '@almina/contracts/rich-text';
import { CurrencyAmount } from './currency-amount';
import { TruckIcon, ChevronRightIcon, ArrowReturnIcon, BanknotesIcon, CreditCardIcon } from './storefront-icons';
import { brandSlug } from '../lib/catalog/merchandising';
import { ProductPurchaseDock } from './product-purchase-dock';
import { GrowthActivity } from './growth-activity';
import { getLocale } from '../lib/server/i18n';
import { shopText as u } from '../lib/i18n-storefront';
import { RecordProductView } from './recently-viewed';
import { ProductReminder } from './product-reminder';
import { InStoreAvailability } from './in-store-availability';
import { ProductReviews } from './product-reviews';
import { SaveProduct } from './save-product';
import { ShareProduct } from './share-product';
import { ProductInformation } from './product-information';
import { ProductOptions } from './product-options';
import { ProductGallery } from './product-gallery';
import { PhotoCredit } from './photo-credit';
import Link from './app-link';
import { permanentRedirect } from 'next/navigation';
import { isSharedRender } from '../lib/server/shared-render';
import { getCategoryTree, getCategoryTreeStrict, getProductVariants, getProductRecommendations, productImages } from '../lib/server/catalog';
import { assistedMetadata, assistedPage } from '../lib/server/assisted-page';
import { MissingPage } from './missing-page';
import { findProductRoute, resolveProductRoute } from '../lib/server/product-route';
import { getProductReviews, getShippingPolicy, getShippingPolicyStrict } from '../lib/server/growth';
import { getPaymentMethods } from '../lib/server/payment-methods';
import { paymentLine } from '../lib/payments';
import { metadataFor } from '../lib/server/seo';
import { getWebEnvironment } from '../lib/server/env';
import { aggregateRatingData, breadcrumbData, productData, reviewListData, type Query } from '../lib/seo';
import { StructuredData } from './structured-data';
import { productOptionLabel, productHref, displayPrice, repeatsName } from '../lib/catalog/model';
import { categoryTrail, productPlace } from '../lib/catalog/taxonomy';
import { ProductGrid, Breadcrumb, StockState } from './storefront';
import { Icon } from './storefront-icon';
import { AddToCart } from './cart-controls';
import { productSignal } from '../lib/analytics/policy';
import { productDescription, productTitle } from '../lib/seo-copy';
/** The product page's content, shared by the storefront route and the cacheable twin (`shared`: no request is read, a failed read
 *  fails the render, and the query is empty because the twin never reads it). */
export async function productMetadata(slug: string, query: Query) {
  const shared = await isSharedRender();
  const product = await findProductRoute(slug, shared);
  if (!product) {
    if (shared) return { title: 'Page not found' };
    const assisted = await assistedPage(`/products/${slug}`);
    if (!assisted) return { title: 'Page not found' };
    const text = assistedMetadata(assisted, (await getLocale()) === 'ar' ? 'ar' : 'en');
    return metadataFor(text.title, text.description, assisted.path, {});
  }
  const image = productImages(product).find(image => !image.startsWith('/'));
  const optionLabel = productOptionLabel(product);
  // Built from the real catalogue fields: the imported SEO fields are mostly generic ("View the listed size, model and pack details…").
  const title = productTitle(product.name, optionLabel, product.seoTitle);
  const description = productDescription({ name: product.name, brand: product.brand || product.familyBrand, category: product.category.name, optionLabel, staff: product.seoDescription });
  return metadataFor(title, description, productHref(product), query, image);
}
type ProductPageProps = { slug: string; query: Query };
export async function ProductPage({ slug, query }: ProductPageProps) {
  const locale = await getLocale();
  const shared = await isSharedRender();
  const found = await findProductRoute(slug, shared);
  if (!found && !shared) {
    const assisted = await assistedPage(`/products/${slug}`);
    if (assisted) return <MissingPage assisted={{ term: assisted.term }} />;
  }
  const product = await resolveProductRoute(slug, shared);
  // A twin never redirects (a cached redirect leaves the browser two Location headers). An address that is stale in the proxy's list
  // after a rename renders the product here, its canonical link already naming the right address, until the list refreshes.
  if (!shared && `/products/${slug}` !== productHref(product) && getWebEnvironment().STOREFRONT_REDIRECTS_VERIFIED) {
    const forwarded = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string') forwarded.append(key, value);
      else if (Array.isArray(value)) for (const item of value) forwarded.append(key, item);
    }
    permanentRedirect(`${productHref(product)}${forwarded.size ? `?${forwarded}` : ''}`);
  }
  const [related,variants,reviews,shippingPolicy,tree,payments] = await Promise.all([getProductRecommendations(product, shared),getProductVariants(product, shared),getProductReviews(product._id),shared ? getShippingPolicyStrict() : getShippingPolicy(),shared ? getCategoryTreeStrict() : getCategoryTree(),getPaymentMethods()]);
  // Main category › section › subcategory, ending at the most precise level this product is listed in.
  const trail = categoryTrail(productPlace(tree, product), locale);
  const leaf = trail.at(-1)!;
  const origin = getWebEnvironment().WEB_ORIGIN;
  const currentPrice = displayPrice(product);
  const signal = productSignal(product, currentPrice);
  const images = productImages(product);
  const brand = product.brand || product.familyBrand;
  const pack = [...new Set([product.strength, product.packLabel, productOptionLabel(product)].filter((part): part is string => Boolean(part) && !repeatsName(product.name, part!)))].join(' · ');
  const suggested = related.filter(item => item._id !== product._id && (!product.familyKey || item.familyKey !== product.familyKey)).slice(0, 6);
  const saving = product.price > currentPrice && product.price > 0 ? Math.round((product.price - currentPrice) / product.price * 100) : 0;
  const structured=productData(origin, product, images,variants, Object.fromEntries(variants.map(member=>[member._id,productImages(member)])),shippingPolicy);
  const reviews_ = reviewListData(reviews);
  const productSchema={...structured,...(aggregateRatingData(reviews)??{}),...(reviews_.length?{review:reviews_}:{})};
  return <><RecordProductView id={product._id} /><StructuredData data={productSchema} />
    <StructuredData data={breadcrumbData(origin, [{ name: 'Home', path: '/' }, { name: u(locale,'Categories'), path: '/categories' }, ...trail.map(step => ({ name: step.name, path: step.path })), { name: product.name, path: productHref(product) }])} />
    <div className="pdp-page pb-24 md:pb-0">
      <Breadcrumb title={product.name} parents={[{ name: u(locale, 'Categories'), path: '/categories' }, ...trail]} />
      <div className="product-detail mb-8 grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] md:gap-10">
        <div className="product-visual min-w-0">
          <ProductGallery
            locale={locale}
            images={images}
            name={product.name}
            cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME}
            actions={<>
              <SaveProduct locale={locale} id={product._id} name={product.name} iconOnly />
              <ShareProduct locale={locale} name={product.name} url={origin + productHref(product)} />
            </>}
          />
          {images.some(image => !image.startsWith('/')) && <PhotoCredit source={product.imageSource} />}
        </div>
        <div className="product-information min-w-0">
          <div className="pdp-heading">
            <div className="pdp-place">
              {brand && <Link href={`/brands/${brandSlug(brand)}`}>{brand}</Link>}
              <Link href={leaf.path}>{leaf.name}</Link>
            </div>
            <h1 className="wrap-anywhere" dir="auto">{product.name}</h1>
            {pack && <p className="m-0 text-sm text-muted">{pack}</p>}
            {reviews?.ratingCount && reviews.average !== null ? (
              <a className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold" href="#product-reviews">
                {locale === 'ar' ? `${reviews.average} من 5 · ${reviews.ratingCount} تقييم` : `${reviews.average} / 5 · ${reviews.ratingCount} reviews`}
              </a>
            ) : null}
          </div>

          <div className="pdp-price-row">
            <div className="pdp-price tabular-nums">
              <p className="m-0 text-2xl font-bold md:text-3xl"><CurrencyAmount value={currentPrice} locale={locale} /></p>
              {saving > 0 && <>
                <del className="text-sm text-muted"><CurrencyAmount value={product.price} locale={locale} /></del>
                <span className="save-sticker">{locale === 'ar' ? `وفّر ${saving}%` : `Save ${saving}%`}</span>
              </>}
            </div>
            <StockState stock={product.stock} />
          </div>
          <ProductOptions product={product} variants={variants} />
          <ProductPurchaseDock>
            <div className="pdp-purchase">
              <AddToCart locale={locale} signal={signal} key={product._id} id={product._id} name={product.name} stock={product.stock} quantityPicker />
            </div>
          </ProductPurchaseDock>
          {payments && product.stock > 0 && <p className="pdp-pay-line"><BanknotesIcon aria-hidden="true" />{payments.card && <CreditCardIcon aria-hidden="true" />}{paymentLine(locale, payments.card)}</p>}
          {product.warnings && <p className="product-purchase-warnings text-sm leading-relaxed">{richTextToPlain(product.warnings)}</p>}
          {product.summary && !repeatsName(product.name, product.summary) && <p className="product-summary my-4 text-sm leading-relaxed">{product.summary}</p>}

          {product.stock <= 0 && <div className="stock-assist"><AssistCard source="out_of_stock" term={product.name} /></div>}

          {/* 1mg product page: delivery and returns as two quiet rows, each opening its policy. */}
          <ul className="pdp-info-rows" aria-label={u(locale, 'Delivery & returns')}>
            <li><Link href="/shipping"><TruckIcon className="pdp-info-icon" aria-hidden="true" /><span><strong>{locale === 'ar' ? 'توصيل مجاني في رأس الخيمة' : 'Free delivery in Ras Al Khaimah'}</strong><small>{locale==='ar'?'يتم تأكيد الإجمالي النهائي عند إتمام الطلب.':'Your final total is confirmed at checkout.'}</small></span><ChevronRightIcon className="pdp-info-chevron rtl:rotate-180" aria-hidden="true" /></Link></li>
            {product.productType === 'general' && product.inStoreAvailable !== false && <li className="pdp-store-row"><InStoreAvailability stock={product.stock} locale={locale} /></li>}
            <li><Link href="/returns"><ArrowReturnIcon className="pdp-info-icon" aria-hidden="true" /><span><strong>{u(locale, 'Returns & refunds')}</strong><small>{u(locale, 'How returns work for pharmacy items.')}</small></span><ChevronRightIcon className="pdp-info-chevron rtl:rotate-180" aria-hidden="true" /></Link></li>
          </ul>
          {product.productType === 'general' && product.contentReviewed === true && <ProductReminder locale={locale} key={product._id} productId={product._id} stock={product.stock} />}
        </div>
      </div>
      <ProductInformation product={product} place={leaf} />
      <div id="product-reviews" className="scroll-mt-6"><ProductReviews locale={locale} reviews={reviews} /></div>
      {suggested.length > 0 && <section className="pdp-related">
        <div className="section-heading">
          <h2>{u(locale, 'Similar products')}</h2>
          <Link href={leaf.path}>{u(locale, 'View category')}<Icon name="arrow" /></Link>
        </div>
        <ProductGrid headingLevel={3} products={suggested} />
      </section>}
    </div>
    <GrowthActivity key={product._id} kind="product" product={signal} />
  </>;
}
