import { publicationIssues, visibleToRetail } from '@almina/contracts';
import { richTextToPlain } from '@almina/contracts/rich-text';
import { deliveryEstimate } from '../policies';
import { googleCategoryFor } from './google-categories';
import { type Product, displayPrice, productHref, productOptionLabel } from './model';
export type FeedChannel='google'|'meta';
export type FeedShipping={feeMinor:number;currency:string};
export const feedColumns=['id','title','description','availability','condition','price','sale_price','link','image_link','brand','gtin','mpn','identifier_exists','item_group_id','size','product_type','google_product_category','additional_image_link'];
export function feedIssues(product:Product,channel:FeedChannel,images:string[]) {
  // Staff only fill in the basics. For Google the rest is automatic: the pharmacy sells new goods only, every general-sale product is
  // exported (no approval switch), the manufacturer identifier status follows the GTIN/MPN the product has, and pack size and
  // description are not required (the feed builds a plain description). Medicines stay excluded below. Meta follows the same rule: every general-sale product with a public photo is listed, medicines never are.
  const missing=publicationIssues(product).filter(issue=>channel!=='google'||!['Pack / specification','Description'].includes(issue));
  if(!visibleToRetail(product))missing.push('Retail visibility');
  if(product.product_id.length>(channel==='google'?50:100))missing.push('Channel identifier length');
  if(product.name.length>150)missing.push('Product title exceeds 150 characters');
  if(channel==='google'&&product.productType!=='general')missing.push('Google UAE healthcare eligibility review (medicines excluded)');
  if(channel==='meta'&&product.identifierStatus==='assigned'&&!product.gtin&&!product.mpn)missing.push('Assigned manufacturer identifier is missing');
  if(channel==='meta'&&product.productType!=='general')missing.push('Meta healthcare eligibility review (medicines excluded)');
  if(!images.length||images.some(url=>!url.startsWith('https://')||/\/product-placeholder\.svg(?:[?#]|$)/.test(url)))missing.push('Public HTTPS product image');
  return [...new Set(missing)];
}
// A plain factual line for products saved without a description, so the listing is never blocked on one.
function fallbackDescription(product:Product){return [product.name,product.brand||product.familyBrand,product.packLabel,`${product.category.name} at Al Mina Pharmacy.`].filter(Boolean).join(' - ');}
export function feedProduct(origin:string,product:Product,images:string[],channel:FeedChannel):Record<string,string>|null {
  if(feedIssues(product,channel,images).length)return null;
  // An active sale is sent as the list price plus a sale price, so Google can show the old price struck through.
  const discounted=product.sale===true&&displayPrice(product)>0&&displayPrice(product)<product.price;
  const label=productOptionLabel(product),title=`${product.name}${label?` — ${label}`:''}`;
  // Never truncate a strength or pack specification to satisfy a title limit.
  if(title.length>150)return null;
  return {id:product.product_id,title,description:richTextToPlain(product.description||'')||fallbackDescription(product),availability:product.stock>0?(channel==='google'?'in_stock':'in stock'):(channel==='google'?'out_of_stock':'out of stock'),condition:'new',price:`${(discounted?product.price:displayPrice(product)).toFixed(2)} AED`,sale_price:discounted?`${displayPrice(product).toFixed(2)} AED`:'',link:new URL(productHref(product),origin).href,image_link:images[0]!,brand:product.brand||product.familyBrand||'',gtin:product.gtin||'',mpn:product.mpn||'',identifier_exists:channel==='google'&&!product.gtin&&!product.mpn?'no':'',item_group_id:product.familyKey||'',size:[product.variantSize,product.variantPackSize].filter(Boolean).join(' / '),product_type:product.category.name,google_product_category:product.googleProductCategory||(channel==='google'?googleCategoryFor(product.category.name):undefined)||'',additional_image_link:images.slice(1).join(',')};
}
export function escapeFeedXml(value:string){return value.replace(/[<>&"']/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[char]!));}
export function feedXml(origin:string,rows:Record<string,string>[],shipping?:FeedShipping) {
  const shippingXml=shipping?`<g:shipping><g:country>AE</g:country><g:service>Standard delivery</g:service><g:price>${(shipping.feeMinor/100).toFixed(2)} ${escapeFeedXml(shipping.currency)}</g:price><g:min_handling_time>${deliveryEstimate.handlingDays.min}</g:min_handling_time><g:max_handling_time>${deliveryEstimate.handlingDays.max}</g:max_handling_time><g:min_transit_time>${deliveryEstimate.transitDays.min}</g:min_transit_time><g:max_transit_time>${deliveryEstimate.transitDays.max}</g:max_transit_time></g:shipping>`:'';
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Al Mina Pharmacy</title><link>${escapeFeedXml(origin)}</link><description>Reviewed product catalog</description>${rows.map(row=>`<item>${feedColumns.filter(key=>row[key]).flatMap(key=>key==='additional_image_link'?row[key]!.split(',').map(image=>`<g:additional_image_link>${escapeFeedXml(image)}</g:additional_image_link>`):[`<g:${key}>${escapeFeedXml(row[key]!)}</g:${key}>`]).join('')}${shippingXml}</item>`).join('')}</channel></rss>`;
}
function csvCell(value:string){const safe=/^[=+@\-\t\r]/.test(value)?`'${value}`:value;return `"${safe.replace(/"/g,'""')}"`;}
export function feedCsv(rows:Record<string,string>[]){return [feedColumns.join(','),...rows.map(row=>feedColumns.map(key=>csvCell(row[key]||'')).join(','))].join('\r\n')+'\r\n';}
