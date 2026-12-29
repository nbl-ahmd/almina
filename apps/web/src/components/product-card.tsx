import { CurrencyAmount } from './currency-amount';
import { getLocale } from '../lib/server/i18n';
import { shopText as u } from '../lib/i18n-storefront';
import { cn } from 'cn';
import Link from './app-link';
import { ArrowRightIcon, OfferSealIcon, PhotoIcon } from './storefront-icons';
import { getImageProps, type ImageLoaderProps } from 'next/image';
import { storefrontImage } from '../lib/catalog/image-delivery';
import { AddToCart } from './cart-controls';
import { productSignal } from '../lib/analytics/policy';
import { SaveProduct } from './save-product';
import { getCategoryTree, productImage } from '../lib/server/catalog';
import { productPlaceChips } from '../lib/catalog/taxonomy';
import { getWebEnvironment } from '../lib/server/env';
import { cartQuantities } from '../lib/server/cart-quantities';
import { displayPrice, productHref, productOptionLabel, type Product } from '../lib/catalog/model';
import { savingPercent } from '../lib/catalog/saving-percent';

export async function ProductPhoto({ product, eager = false, priority = false }: { product: Product; eager?: boolean; priority?: boolean }) {
  const locale = await getLocale();
  const src = productImage(product);
  if (src === '/product-placeholder.svg') {
    return <span className="product-photo-fallback">
      <PhotoIcon aria-hidden="true" />
      <span>{locale === 'ar' ? 'الصورة غير متاحة' : 'Image unavailable'}</span>
    </span>;
  }
  // A plain <img> built on the server: a product grid holds dozens of photos and none of them needs client code.
  // If a photo fails, the hidden block beside it is shown instead (see ProductPhotoFallback).
  const cloudName = getWebEnvironment().CLOUDINARY_CLOUD_NAME;
  const loader = ({ src: path, width }: ImageLoaderProps) => storefrontImage(path, cloudName, width) ?? path;
  const direct = storefrontImage(src, cloudName, 640) !== null;
  const { props } = getImageProps({
    src, alt: product.name, width: 480, height: 480, sizes: '(max-width:599px) 42vw, (max-width:1199px) 26vw, 240px',
    loading: eager ? 'eager' : 'lazy', ...(priority ? { fetchPriority: 'high' as const } : {}), className: 'product-pack', ...(direct ? { loader } : {}),
  });
  const label = locale === 'ar' ? 'الصورة غير متاحة' : 'Image unavailable';
  return <>
    {/* eslint-disable-next-line @next/next/no-img-element -- props come from getImageProps, which builds the optimised srcSet */}
    <img {...props} data-product-photo="" alt={product.name} />
    <span hidden data-photo-fallback="" className="product-pack product-image-fallback" role="img" aria-label={product.name}><PhotoIcon aria-hidden="true" /><span>{label}</span></span>
  </>;
}

export async function ProductPrice({ product }: { product: Product }) {
  const locale = await getLocale();
  const onSale = Boolean(product.sale) && displayPrice(product) < product.price;
  return <p className={cn('product-price', onSale && 'product-price-sale')} data-price>
    <span>{product.familyPriceVaries ? u(locale, 'From ') : ''}<CurrencyAmount value={displayPrice(product)} locale={locale} /></span>
    {onSale ? <del><CurrencyAmount value={product.price} locale={locale} /></del> : null}
  </p>;
}

export async function ProductCard({ product, headingLevel = 3, className, eager = false, priority = false }: {
  product: Product;
  headingLevel?: 2 | 3;
  className?: string;
  eager?: boolean;
  priority?: boolean;
}) {
  const locale = await getLocale();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const options = Boolean(product.familyKey && (product.familyOptionCount ?? 0) > 1);
  const pack = productOptionLabel(product) || product.packLabel;
  const saving = product.sale ? Math.max(0, product.price - displayPrice(product)) : 0;
  const places = productPlaceChips(await getCategoryTree(), product, locale);
  const discount = saving > 0 ? savingPercent(product.price, displayPrice(product)) : 0;

  return <article
    data-product-id={product._id}
    className={cn('product-card relative flex min-w-0 flex-col gap-1', className)}
  >
    <div className="product-tile-media relative aspect-square shrink-0">
      <Link href={productHref(product)} aria-label={locale === 'ar' ? `عرض ${product.name}` : `View ${product.name}`} className="product-media absolute inset-0 rounded-card bg-well">
        <div className="absolute inset-[11%] grid grid-rows-[minmax(0,1fr)] place-items-center">
          <ProductPhoto product={product} eager={eager} priority={priority} />
        </div>
      </Link>
      <div className="pointer-events-none absolute start-1 top-1 flex max-w-[calc(100%-52px)] flex-wrap items-start gap-1">
        {/* Availability badge only when it changes the decision; available stock is the default state. */}
        {product.stock <= 0 ? <span className="rounded-tag bg-card px-1.5 py-0.5 text-[11px] leading-tight font-semibold text-muted">{u(locale, 'Currently unavailable')}</span> : null}
        {/* Talabat-style deal sticker: the real saving in dirhams (sale price vs former price). */}
        {saving > 0 && <span className="save-sticker" data-discount={discount > 0 ? discount : undefined}><OfferSealIcon weight="fill" aria-hidden="true" /><span>{locale === 'ar' ? 'وفّر ' : 'Save '}<CurrencyAmount value={saving} locale={locale} /></span></span>}
      </div>
      <div className="absolute end-0 top-0">
        <SaveProduct id={product._id} name={product.name} locale={locale} iconOnly />
      </div>
    </div>
    {places.length ? <ul className="product-places" aria-label={locale === 'ar' ? 'مدرج في' : 'Listed in'}>
      {places.map(place => <li key={place.id}><Link href={place.href} className="product-place" title={place.label}><span dir="auto">{place.label}</span></Link></li>)}
    </ul> : null}
    {/* The name sets the direction for itself and its pack size, so an English name in the Arabic shop is cut at its end. */}
    <div className="product-card-identity grid min-w-0 gap-1" dir="auto">
      <Heading><Link href={productHref(product)} className="product-title" title={product.name}>{product.name}</Link></Heading>
      {(pack || product.brand) && <p className="product-tile-meta product-tile-pack" title={pack || product.brand} dir="auto">{pack || product.brand}</p>}
      {options && <p className="product-tile-meta"><bdi>{locale === 'ar' ? `الخيارات المتاحة: ${product.familyOptionCount}` : `${product.familyOptionCount} options available`}</bdi></p>}
    </div>
    <div className="product-card-purchase mt-auto">
      <div className="product-card-buy-row">
        <ProductPrice product={product} />
        {options ? <Link className="tile-options" href={productHref(product)}>{u(locale, 'Choose options')}</Link> : <AddToCart locale={locale} signal={productSignal(product, displayPrice(product))} id={product._id} stock={product.stock} name={product.name} href={productHref(product)} compact initialInCart={(await cartQuantities()).get(product._id) ?? 0} />}
      </div>
    </div>
  </article>;
}

export async function CompactProductCard({ product }: { product: Product }) {
  const locale = await getLocale();
  return <article className="compact-product-card">
    <Link href={productHref(product)} className="compact-product-media" aria-label={locale === 'ar' ? `عرض ${product.name}` : `View ${product.name}`}><ProductPhoto product={product} /></Link>
    <div className="compact-product-identity">
      <h3><Link href={productHref(product)} className="product-title" title={product.name} dir="auto">{product.name}</Link></h3>
      <ProductPrice product={product} />
    </div>
    <Link href={productHref(product)} className="compact-product-open" aria-label={locale === 'ar' ? `عرض ${product.name}` : `View ${product.name}`}><ArrowRightIcon aria-hidden="true" /></Link>
  </article>;
}
