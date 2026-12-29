import { getLocale } from '../lib/server/i18n';
import { shopText as u } from '../lib/i18n-storefront';
import Link from './app-link';
import type { Product } from '../lib/catalog/model';
import { ChevronDownIcon } from './storefront-icons';
import { RichText } from './rich-text';
import { PharmacyHelp } from './pharmacy-contact';
import { ReadMore } from './read-more';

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
  const about = product.description || u(locale,'Contact the pharmacy for more information about this product.');
  return <section className="product-info-panel" aria-label={u(locale,"Product details")}>
    <div className="pdp-story">
      <nav className="pdp-tabs" aria-label={u(locale,"Product information sections")}>
        <a href="#product-description">{u(locale,"Overview")}</a>
        {product.usage ? <a href="#product-usage">{u(locale,"How to use")}</a> : null}
        <a href="#product-facts">{u(locale,"Specifications")}</a>
      </nav>
      <div id="product-description">
        <h2>{u(locale,"About this product")}</h2>
        {about.length > 360 ? <ReadMore locale={locale} about={u(locale,"About this product")}><Description text={about} /></ReadMore> : <Description text={about} />}
      </div>
      {sections.length ? <div className="pdp-folds">{sections.map(([id, title, value]) => <details key={id} id={id} className="pdp-fold">
        <summary>{u(locale,title)}<ChevronDownIcon aria-hidden="true" /></summary>
        <Description text={value} />
      </details>)}</div> : null}
    </div>
    <aside className="product-facts">
      <div id="product-facts" aria-labelledby="product-specifications-title">
        <h2 id="product-specifications-title">{u(locale,"Product specifications")}</h2>
        <dl>
          <div><dt>{u(locale,"Category")}</dt><dd><Link href={place.path}><bdi>{place.name}</bdi></Link></dd></div>
          {facts.map(([label, value]) => <div key={label}><dt>{u(locale,label)}</dt><dd><bdi>{value}</bdi></dd></div>)}
        </dl>
      </div>
      <div id="product-support"><PharmacyHelp locale={locale} title={u(locale,"Need help choosing?")} body={u(locale,"Ask Al Mina Pharmacy about product details or use before you order.")} /></div>
    </aside>
  </section>;
}
