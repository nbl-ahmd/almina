import { getLocale } from '../lib/server/i18n';
import { shopText as u } from '../lib/i18n-storefront';
import Link from './app-link';
import type { Product } from '../lib/catalog/model';
import { Icon } from './storefront-icon';
import { RichText } from './rich-text';

/** Catalogue text is often English inside the Arabic shop. The language of the text itself sets the direction of the whole block,
 *  so bullets, full stops and units stay on the correct side. */
const textLanguage = (text: string) => /[\u0600-\u06ff]/.test(text) ? { lang: 'ar', dir: 'rtl' as const } : { lang: 'en', dir: 'ltr' as const };
const Description = ({ text }: { text: string }) => <div {...textLanguage(text)}><RichText text={text} /></div>;

export async function ProductInformation({ product, place }: { product: Product; place: { name: string; path: string } }) {
  const locale = await getLocale();
  const sections = [
    ['product-usage', 'How to use', product.usage],
    ['product-ingredients', 'Ingredients / materials', product.ingredients],
    ['product-warnings', 'Warnings & precautions', product.warnings],
    ['product-storage', 'Storage', product.storage],
  ].filter((section): section is [string, string, string] => Boolean(section[2]?.trim()));
  const facts = [
    ['Brand', product.brand || product.familyBrand], ['Pack size', product.packLabel],
    ['Sold as', product.saleUnit], ['Form', product.productForm], ['Strength', product.strength],
    ['Manufacturer', product.manufacturer], ['GTIN', product.gtin], ['Product ID', product.product_id],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  return <section className="product-info-panel" aria-label={u(locale,"Product details")}>
    <nav className="mb-7 flex gap-5 scrollbar-none overflow-x-auto border-b text-sm font-semibold whitespace-nowrap" aria-label={u(locale,"Product information sections")}>
      <a className="inline-flex min-h-11 items-center border-b-2" href="#product-description">{u(locale,"Overview")}</a>
      {product.usage ? <a className="inline-flex min-h-11 items-center" href="#product-usage">{u(locale,"How to use")}</a> : null}
      <a className="inline-flex min-h-11 items-center" href="#product-facts">{u(locale,"Specifications")}</a>
    </nav>
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)] lg:gap-12">
      <div className="min-w-0 max-w-prose">
        <div id="product-description" className="scroll-mt-6 pb-6">
          <h2 className="mb-4 text-xl font-bold">{u(locale,"About this product")}</h2>
          <Description text={product.description || u(locale,'Contact the pharmacy for more information about this product.')} />
        </div>
        {sections.map(([id, title, value]) => <details key={id} id={id} className="group scroll-mt-6 border-t">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
            {u(locale,title)}<span className="group-open:hidden"><Icon name="plus" /></span><span className="hidden group-open:block"><Icon name="minus" /></span>
          </summary>
          <div className="pb-5"><Description text={value} /></div>
        </details>)}
      </div>
      <aside className="product-facts min-w-0 space-y-7">
        <div id="product-facts" className="scroll-mt-6" aria-labelledby="product-specifications-title">
          <h2 id="product-specifications-title" className="mb-4 text-lg font-bold">{u(locale,"Product specifications")}</h2>
          <dl className="m-0 divide-y border-y text-sm">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-4 py-3"><dt>{u(locale,"Category")}</dt><dd className="m-0 wrap-anywhere"><Link href={place.path}><bdi>{place.name}</bdi></Link></dd></div>
            {facts.map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-4 py-3"><dt>{u(locale,label)}</dt><dd className="m-0 font-medium wrap-anywhere"><bdi>{value}</bdi></dd></div>)}
          </dl>
        </div>
        <div id="product-support" className="border-t pt-5">
          <h2 className="mb-2 text-base font-bold">{u(locale,"Need help choosing?")}</h2>
          <p className="mb-3 text-sm leading-6">{u(locale,"Ask Al Mina Pharmacy about product details or use before you order.")}</p>
          <a className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold" href="tel:+971504825007"><Icon name="phone" />{u(locale,"Call the pharmacy")}</a>
        </div>
      </aside>
    </div>
  </section>;
}
