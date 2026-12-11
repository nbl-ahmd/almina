import 'server-only';
import { cloudinaryImage } from '@almina/contracts';
import {searchProducts,type SearchMetadata} from './search';
import { cache } from 'react';
import { getWebEnvironment } from './env';
import { readCategory, readProduct, objectId, publicId, slugIdentity, type Category, type Product } from '../catalog/model';
import { catalogContentTags, catalogReadPolicy, windowedReadPolicy } from '../catalog/cache-policy';
import { bannerDestination } from '../catalog/merchandising';
import { publicImage } from '../catalog/image-delivery';
import { CatalogUnavailable, catalogArray, readCatalogResponse } from './catalog-response';
import { buildCategoryTree, emptyTaxonomy, findInTree, readTaxonomyData, type CategoryPlace } from '../catalog/taxonomy';
import { fetchRead } from './api-read';
import { isSharedRender } from './shared-render';
import { serverIdentity } from '@almina/config/web-identity';

export async function legacyRead(path: string, content = false, allowMissing = false, browse = false, view?: 'card'): Promise<unknown> {
  const env = getWebEnvironment();
  const development = env.APP_ENV === 'development';
  let response: Response;
  try {
    const { headers: cacheHeaders, ...policy } = { headers: {}, ...(browse ? windowedReadPolicy(catalogContentTags.products) : catalogReadPolicy(path, content)) };
    response = await fetchRead(new URL(path, env.LEGACY_API_ORIGIN), {
      ...policy, headers: { Accept: 'application/json', ...(view ? { 'x-catalog-view': view } : {}), ...cacheHeaders, ...serverIdentity() },
      redirect: 'error',
    }, 8000);
  } catch { throw new CatalogUnavailable('connection', development); }
  return readCatalogResponse(response, allowMissing, development);
}
function array(value: unknown): unknown[] {
  return catalogArray(value, getWebEnvironment().APP_ENV === 'development');
}
// Missing legacy disabled fields are public too; normalize before exposing anything.
export const getCategories = cache(async () => array(await legacyRead('/api/category', true))
  .map(readCategory).filter(category => category !== null));
const getFreshCategories = cache(async () => array(await legacyRead('/api/category'))
  .map(readCategory).filter(category => category !== null));
/** Main categories and subcategories (names, order and artwork only), shared and purged like the category list. An API
 *  from before the hierarchy answers "not found", which reads as an empty hierarchy. A failed request throws. */
export const getTaxonomy = cache(async () => readTaxonomyData(await legacyRead('/api/taxonomy', true, true)));
/** For cached pages: a failed read must fail the render (Next then keeps the last good copy) instead of caching an empty menu. */
export const getCategoryTreeStrict = cache(async () => buildCategoryTree(await getTaxonomy()));
/** For menus and breadcrumbs, which stay useful without the hierarchy. */
export const getCategoryTree = cache(async () => buildCategoryTree(await getTaxonomy().catch(() => emptyTaxonomy)));
/** `shared` (cached pages): resolve against the shared category list, which staff saves purge, instead of a live read. */
export async function getCategory(identity: string, shared = false) {
  if (!objectId.test(identity)) return null;
  if (shared) return (await getCategories()).find(category => category._id === identity) ?? null;
  // The legacy single-category handler returns 500 for missing IDs. Resolve against the public list instead.
  // Identity/visibility and cart checks bypass the presentation cache.
  return (await getFreshCategories()).find(category => category._id === identity) ?? null;
}
export async function getProducts(options: { page?: number; category?: string; subcategory?: string; mainCategory?: string; offers?: boolean; featured?: boolean; q?: string; inStock?: boolean; minPrice?: number; maxPrice?: number; sort?: 'relevance'|'price-asc'|'price-desc'|'name'; brand?:string;locale?:'en'|'ar';literal?:boolean;form?:string;size?:string;audience?:string;bodyArea?:string;concern?:string;feature?:string; /** The storefront chose this search term, so its result may be shared for the browse cache window. */ sharedSearch?:boolean } = {}) {
  const page = Math.max(1, Math.min(options.q||options.brand?10:1000, options.page ?? 1));
  // The plain catalogue listing has no brand filter, so a brand on its own is searched by its name and narrowed to that brand.
  const q=options.q||options.brand;
  if(q){
    try{return await searchProducts({q:q.slice(0,80),page,locale:options.locale??'en',sort:options.sort??'relevance',
      ...(options.category&&objectId.test(options.category)?{category:options.category}:{}),...(options.subcategory&&objectId.test(options.subcategory)?{subcategory:options.subcategory}:{}),...(options.mainCategory&&objectId.test(options.mainCategory)?{mainCategory:options.mainCategory}:{}),...(options.brand?{brand:options.brand}:{}),
      ...Object.fromEntries((['form','size','audience','bodyArea','concern','feature'] as const).flatMap(key=>options[key]?[[key,options[key]]]:[])),
      ...(options.featured?{featured:'true'}:{}),...(options.offers?{offers:'true'}:{}),...(options.inStock===undefined?{}:{inStock:String(options.inStock)}),
      ...(options.minPrice===undefined?{}:{minPrice:options.minPrice}),...(options.maxPrice===undefined?{}:{maxPrice:options.maxPrice}),...(options.literal?{literal:'true'}:{})},options.sharedSearch===true);}
    catch(error){if(await isSharedRender())throw error;return {products:[] as Product[],hasNext:false,page,search:undefined as SearchMetadata|undefined,searchUnavailable:true};}
  }
  const filter: Record<string, boolean | string> = { disabled: false };
  if (options.category && objectId.test(options.category)) filter.category = options.category;
  if (options.subcategory && objectId.test(options.subcategory)) filter.subcategory = options.subcategory;
  if (options.mainCategory && objectId.test(options.mainCategory)) filter.mainCategory = options.mainCategory;
  if (options.offers) filter.sale = true;
  if (options.featured) filter.featured = true;
  const params = new URLSearchParams({ disabledCat: 'false', groupFamilies:'true', limit: '30', offset: String((page - 1) * 30) });
  if (options.inStock !== undefined) params.set('inStock', String(options.inStock));
  if (options.minPrice !== undefined) params.set('minPrice', String(options.minPrice));
  if (options.maxPrice !== undefined) params.set('maxPrice', String(options.maxPrice));
  if (options.sort) params.set('sort', options.sort);
  params.set('filter', JSON.stringify(filter));
  // The first pages of ordinary browsing are shared for a short window; narrow price filters and deep pages are always live.
  const browse = page <= 5 && options.minPrice === undefined && options.maxPrice === undefined;
  const raw = array(await legacyRead(`/api/products?${params}`, false, false, browse, 'card'));
  return { products: raw.map(readProduct).filter(product => product !== null), hasNext: raw.length === 30, page,search:undefined as SearchMetadata|undefined,searchUnavailable:false };
}
/** A category with nothing to show is a soft 404: keep it out of the index and the sitemap until products are listed.
 *  Reads the same first page the listing renders; if the catalogue cannot answer, the page keeps its normal indexing. */
export async function categoryHasNoProducts(filter: { category?: string; subcategory?: string; mainCategory?: string }, strict = false) {
  const first = await categoryFirstPage(filter, strict);
  return first !== null && first.length === 0;
}
/** The products on a category's first page, the same read the listing renders; null when the catalogue cannot answer. */
export async function categoryFirstPage(filter: { category?: string; subcategory?: string; mainCategory?: string }, strict = false) {
  const first = strict ? await getProducts({ ...filter, sort: 'relevance' }) : await getProducts({ ...filter, sort: 'relevance' }).catch(() => null);
  return first?.products ?? null;
}
const noDetail = () => ({product:null,variants:[] as Product[],related:[] as Product[]});
/** `shared` (cached pages): read through the browse window, purged with the products tag, and let a failure or an unreadable
 *  record fail the render instead of caching a "not found" page. */
const getProductDetail = cache(async (id: string, shared = false) => {
  if (!publicId.test(id)) return noDetail();
  const data = await legacyRead(`/api/products/details/${encodeURIComponent(id)}`, false, true, shared);
  if (!data || typeof data !== 'object' || !('product' in data)) return noDetail();
  const raw = data as {product:unknown;variants?:unknown;relatedProducts?:unknown};
  const product = readProduct(raw.product);
  if (shared && raw.product && !product) throw new CatalogUnavailable('format', getWebEnvironment().APP_ENV === 'development');
  return {product,related:Array.isArray(raw.relatedProducts)?raw.relatedProducts.map(readProduct).filter((item):item is Product=>item!==null):[],variants:Array.isArray(raw.variants)?raw.variants.map(readProduct).filter((item):item is Product=>item!==null):[]};
});
export const getProductByPublicId = cache(async (id:string, shared = false)=>(await getProductDetail(id, shared)).product);
export async function getProductRecommendations(product:Product, shared = false){return (await getProductDetail(product.product_id, shared)).related;}
export async function getProductVariants(product:Product, shared = false) {
  return product.familyKey ? (await getProductDetail(product.product_id, shared)).variants : [];
}
export const getProductById = cache(async (id: string, shared = false): Promise<Product | null> => {
  if (!objectId.test(id)) return null;
  // `shared` (cached pages): the browse window, purged with the product tag, like the cards on listing pages.
  const data = await legacyRead(`/api/products/${id}`, false, true, shared);
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, unknown>;
  const category = typeof raw.category === 'string' ? await getCategory(raw.category, shared) : raw.category;
  return readProduct({ ...raw, category });
});
export async function resolveProduct(slug: string, shared = false) {
  const id = slugIdentity(slug);
  return id ? getProductByPublicId(id, shared) : null;
}
export async function resolveCategory(slug: string) {
  const id = slugIdentity(slug) ?? slug;
  return getCategory(id);
}
/** What a category address names. A section is resolved exactly as before, from the live category list. Main categories
 *  and subcategories come from the hierarchy; if it cannot be read the request fails rather than answering "not found". */
export async function resolveCategoryPlace(slug: string, shared = false): Promise<(CategoryPlace & { category: Category | null }) | null> {
  const id = slugIdentity(slug) ?? slug;
  if (!objectId.test(id)) return null;
  const category = await getCategory(id, shared);
  if (category) {
    const place = findInTree(await (shared ? getCategoryTreeStrict() : getCategoryTree()), id);
    return { main: place?.main ?? null, section: place?.section ?? { ...category, subcategories: [] }, subcategory: null, category };
  }
  const place = findInTree(buildCategoryTree(await getTaxonomy()), id);
  if (!place) return null;
  if (!place.section) return { ...place, category: null };
  // A section address that the live list no longer has is hidden, whatever the shared hierarchy still says.
  if (!place.subcategory) return null;
  const section = await getCategory(place.section._id, shared);
  return section ? { ...place, category: section } : null;
}
function fileName(value: string | undefined) {
  return value && /^[a-zA-Z0-9_.-]+$/.test(value) ? value : null;
}
export function productImage(product: Product) {
  const cloudinary = publicImage(product.cloudinaryImages?.[0], getWebEnvironment().CLOUDINARY_CLOUD_NAME, getWebEnvironment().APP_ENV === 'production');
  if (cloudinary) return cloudinary;
  const image = fileName(product.image);
  if (process.env.ALMINA_LOCAL_DEMO === '1' && image?.startsWith('demo-catalog-')) return `/demo-catalog/${image}`;
  if (image) return `https://cdn.alminapharmacy.com/cdn/products/${image}`;
  const legacy = fileName(product.images?.[0]);
  return legacy ? `${getWebEnvironment().LEGACY_API_ORIGIN}/api/products/images/${legacy}` : '/product-placeholder.svg';
}
export function categoryImage(image: string | undefined, stored?: string) {
  const direct = publicImage(stored, getWebEnvironment().CLOUDINARY_CLOUD_NAME, getWebEnvironment().APP_ENV === 'production');
  if (direct) return direct;
  const name = fileName(image);
  if (process.env.ALMINA_LOCAL_DEMO === '1' && name?.startsWith('demo-catalog-')) return `/demo-catalog/${name}`;
  return name && name!=='305dd291-e32e-4d7f-9abb-aae212c434a4.webp' ? `https://cdn.alminapharmacy.com/cdn/categories/${name}` : '/product-placeholder.svg';
}
/** Homepage banners for a language: ones saved for it, and ones saved without a language. */
export async function getBanners(locale?: 'en' | 'ar') {
  const { CLOUDINARY_CLOUD_NAME: cloudName } = getWebEnvironment();
  return array(await legacyRead('/api/banners', true)).flatMap(value => {
    if (!value || typeof value !== 'object') return [];
    const raw = value as Record<string, unknown>;
    if (locale && (raw.locale === 'en' || raw.locale === 'ar') && raw.locale !== locale) return [];
    const filename = fileName(typeof raw.image === 'string' ? raw.image : undefined);
    const artwork: unknown[] = Array.isArray(raw.cloudinaryImages) ? raw.cloudinaryImages : [];
    const image = cloudinaryImage(artwork[0], cloudName)
      ?? (filename ? `https://cdn.alminapharmacy.com/cdn/banners/${filename}` : null);
    const mobileImage = cloudinaryImage(artwork[1], cloudName);
    return image ? [{ image, ...(mobileImage ? { mobileImage } : {}),
      name: typeof raw.name === 'string' ? raw.name : 'Al Mina Pharmacy offers', href: bannerDestination(raw.link) }] : [];
  });
}

export function productImages(product: Product) {
  const cloudinary = product.cloudinaryImages?.flatMap(value => {
    const image = publicImage(value, getWebEnvironment().CLOUDINARY_CLOUD_NAME, getWebEnvironment().APP_ENV === 'production');
    return image ? [image] : [];
  }) ?? [];
  const images = product.images?.flatMap(value => {
    const name = fileName(value);
    if (process.env.ALMINA_LOCAL_DEMO === '1' && name?.startsWith('demo-catalog-')) return [`/demo-catalog/${name}`];
    return name ? [`${getWebEnvironment().LEGACY_API_ORIGIN}/api/products/images/${name}`] : [];
  }) ?? [];
  return [...new Set([productImage(product), ...cloudinary, ...images])];
}

/** Artwork only: share the browse window, and purge on product changes. No prices or stock are read from this response. */
/** `strict` (cached pages): an unavailable service throws instead of reading as "no artwork", so no artwork-less copy is stored. */
export const getCategoryArtwork = cache(async (strict = false) => {
 const env=getWebEnvironment();
 const {headers,...policy}=windowedReadPolicy(catalogContentTags.products);
 const response=await fetch(new URL('/api/v1/catalog/category-artwork',env.API_ORIGIN),{...policy,headers:{Accept:'application/json',...headers,...serverIdentity()},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok){if(strict)throw new Error('Category artwork unavailable');return new Map<string,string>();}
 const raw:unknown=await response.json();
 if(!raw||typeof raw!=='object'||!('data' in raw)||!Array.isArray(raw.data)){if(strict)throw new Error('Category artwork unreadable');return new Map<string,string>();}
 const photos=new Map<string,string>();
 for(const row of raw.data){
  if(!row||typeof row!=='object'||typeof row._id!=='string'||!objectId.test(row._id))continue;
  const direct=Array.isArray(row.cloudinaryImages)?publicImage(row.cloudinaryImages[0],env.CLOUDINARY_CLOUD_NAME,env.APP_ENV==='production'):null;
  const filename=fileName(typeof row.image==='string'?row.image:undefined);
  const legacy=Array.isArray(row.images)?fileName(row.images[0]):null;
  const src=direct??(process.env.ALMINA_LOCAL_DEMO==='1'&&filename?.startsWith('demo-catalog-')?`/demo-catalog/${filename}`:filename?`https://cdn.alminapharmacy.com/cdn/products/${filename}`:legacy?`${env.LEGACY_API_ORIGIN}/api/products/images/${legacy}`:null);
  if(src)photos.set(row._id,src);
 }
 return photos;
});
