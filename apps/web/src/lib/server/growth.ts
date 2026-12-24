import 'server-only';
import { cache } from 'react';
import { commercePolicySchema, growthPageSchema, homeLayoutAdminSchema, homeLayoutSchema, pharmacyProfileSchema, branchDirectorySchema, assistedItemsSchema, type GrowthPage } from '@almina/contracts';
import { z } from 'zod';
import { getWebEnvironment } from './env';
import { catalogContentTags, windowedReadPolicy } from '../catalog/cache-policy';
import type { ShippingPolicy } from '../policies';
import { fetchRead } from './api-read';
import { isSharedRender } from './shared-render';
import { serverIdentity, visitorIdentity } from '@almina/config/web-identity';
import { headers } from 'next/headers';
// Published storefront content is shared for a short window and purged when staff save through the website.
async function read(path:string) {
  const policy=windowedReadPolicy(catalogContentTags.growth);
  const response=await fetchRead(new URL('/api/v1/growth/'+path,getWebEnvironment().API_ORIGIN),{...policy,headers:{...policy.headers,...serverIdentity()},redirect:'error'},6000);
  if(response.status===404)return null;
  if(!response.ok)throw new Error('Content service unavailable');
  return (await response.json() as {data:unknown}).data;
}
export const getPharmacyProfile=cache(async()=>pharmacyProfileSchema.parse(await read('profile')??{}));
/** Items supplied only through the pharmacist. A failed read means none are treated as listed. */
export const getAssistedItems=cache(async()=>{try{return assistedItemsSchema.parse(await read('assisted')??{}).items;}catch{return [];}});
export const getBranchDirectory=cache(async()=>{try{return branchDirectorySchema.parse(await read('branches')??{});}catch{return branchDirectorySchema.parse({});}});
export async function getGrowthPages(kind?:GrowthPage['kind'],locale='en',offset=0){const query=new URLSearchParams({merchandising:'1',locale,offset:String(offset),...(kind?{kind}:{})});return z.object({items:z.array(growthPageSchema),hasNext:z.boolean()}).parse(await read('pages?'+query)??{items:[],hasNext:false});}
export const getGrowthPage=cache(async(kind:GrowthPage['kind'],slug:string,locale='en')=>{const row=await read('page?'+new URLSearchParams({kind,slug,locale,merchandising:'1'}));return row?growthPageSchema.parse(row):null;});

// Live delivery policy used by /shipping and by Product JSON-LD. A missing or
// unavailable policy omits shippingDetails rather than publishing invented fees.
export const getShippingPolicy=cache(async():Promise<ShippingPolicy|null>=>{try{return commercePolicySchema.parse(await read('shipping'));}catch{return null;}});

/** For cached pages: a failed read throws (so the last good copy stays) instead of reading as "no policy". */
export const getShippingPolicyStrict=cache(async():Promise<ShippingPolicy|null>=>{const row=await read('shipping');return row?commercePolicySchema.parse(row):null;});

export async function getProductReviews(productId:string){
 try{return z.object({items:z.array(z.object({rating:z.number().int().min(1).max(5),displayName:z.string(),title:z.string(),body:z.string(),createdAt:z.string(),verifiedPurchase:z.literal(true)})),ratingCount:z.number().int().nonnegative(),average:z.number().nullable()}).nullable().parse(await read('reviews?productId='+encodeURIComponent(productId)));}catch(error){if(await isSharedRender())throw error;return null;}
}

/** Cached per render: the page shell and the home page both need it. */
export const getHomepageCampaigns=cache(async(locale: 'en' | 'ar')=>z.array(growthPageSchema).max(24).parse(await read('campaigns?'+new URLSearchParams({locale}))??[]));

/** Published homepage layout, or null for the built-in homepage (no layout, unpublished, invalid or service unavailable). */
export const getHomeLayout=cache(async(locale:'en'|'ar')=>{try{const row=await read('home-layout?'+new URLSearchParams({locale}));const parsed=row?homeLayoutSchema.safeParse(row):null;return parsed?.success?parsed.data:null;}catch(error){if(await isSharedRender())throw error;return null;}});

/** Staff preview of the saved (unpublished) homepage layout. Only an admin session can read it; anyone else gets null. */
export async function getHomeLayoutDraft(locale:'en'|'ar'){
 try{
  const {currentIdentity,sessionHeader}=await import('./admin/gateway');
  if((await currentIdentity())?.role!=='admin')return null;
  const response=await fetch(new URL('/api/v1/admin/growth/home-layout?'+new URLSearchParams({locale}),getWebEnvironment().API_ORIGIN),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000),headers:{cookie:await sessionHeader(),origin:getWebEnvironment().WEB_ORIGIN,...visitorIdentity(await headers())}});
  if(!response.ok)return null;
  const parsed=homeLayoutAdminSchema.safeParse((await response.json() as {data:unknown}).data);
  return parsed.success?parsed.data:null;
 }catch{return null;}
}

/** Every brand shoppers can see, or null when the service cannot say (the caller then uses the brands on the current catalogue page). */
/** For cached pages: a failed read throws instead of reading as "unavailable". */
export async function getCatalogueBrandsStrict(){const row=await read('brands');return row===null?null:z.array(z.string().min(1)).max(2000).parse(row);}
export async function getCatalogueBrands(){try{return z.array(z.string().min(1)).max(2000).parse(await read('brands'));}catch{return null;}}

/** All published brand pages (the list endpoint returns 50 at a time). */
export async function getAllBrandPages(locale:'en'|'ar',strict=false){
 const pages:GrowthPage[]=[];
 for(let offset=0;offset<=1000;offset+=50){const result=strict?await getGrowthPages('brand',locale,offset):await getGrowthPages('brand',locale,offset).catch(()=>null);if(!result)break;pages.push(...result.items);if(!result.hasNext)break;}
 return pages;
}
