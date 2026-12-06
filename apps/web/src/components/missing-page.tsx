import Link from './app-link';
import { getLocale } from '../lib/server/i18n';
import { getPharmacyProfile, getCatalogueBrands } from '../lib/server/growth';
import { getCategories } from '../lib/server/catalog';
import { brandSlug } from '../lib/catalog/merchandising';
import { categoryHref } from '../lib/catalog/model';
import { businessContact } from '../lib/policies';
import { AssistCard } from './assist-card';

/** The page for an address that no longer leads anywhere. Always a next step: ask the pharmacist, search, or open a live category or brand.
 *  The page keeps its 404 status (the caller threw notFound), so search engines drop the old address while the visitor is still helped. */
export async function MissingPage({ assisted }: { assisted?: { term: string } } = {}) {
  const [locale, profile, categories, brands] = await Promise.all([getLocale(), getPharmacyProfile().catch(() => null),
    getCategories().catch(() => []), getCatalogueBrands().catch(() => null)]);
  const ar = locale === 'ar';
  const main = categories.filter(item => !item.disabled && !item.mainCategory).slice(0, 8);
  const shownBrands = (brands ?? []).filter(name => brandSlug(name)).slice(0, 8);
  return <section className="missing-page" aria-label={ar ? 'اسأل الصيدلي' : 'Ask our pharmacist'}>
    <AssistCard source={assisted ? 'assisted_page' : 'not_found'} {...(assisted ? { term: assisted.term, section: 'brands' as const } : {})} />
    <form className="missing-search" action="/search" role="search" method="get">
      <label htmlFor="missing-q">{ar ? 'أو ابحث في المتجر' : 'Or search the shop'}</label>
      <div><input id="missing-q" name="q" type="search" autoComplete="off" maxLength={80} placeholder={ar ? 'ابحث عن منتج أو علامة تجارية' : 'Search for a product or brand'} />
        <button type="submit" className="button">{ar ? 'بحث' : 'Search'}</button></div>
    </form>
    {main.length ? <nav className="missing-links" aria-label={ar ? 'الفئات' : 'Shop by category'}><h2>{ar ? 'تسوق حسب الفئة' : 'Shop by category'}</h2>
      <ul>{main.map(item => <li key={item._id}><Link className="qc-chip" href={categoryHref(item)}>{ar && item.nameAr ? item.nameAr : item.name}</Link></li>)}</ul></nav> : null}
    {shownBrands.length ? <nav className="missing-links" aria-label={ar ? 'العلامات التجارية' : 'Popular brands'}><h2>{ar ? 'علامات تجارية شائعة' : 'Popular brands'}</h2>
      <ul>{shownBrands.map(name => <li key={name}><Link className="qc-chip" href={`/brands/${brandSlug(name)}`}>{name}</Link></li>)}</ul></nav> : null}
    <div className="missing-store"><h2>{ar ? 'الصيدلية' : 'Visit the pharmacy'}</h2>
      <p>{businessContact.name}{profile?.verified && profile.address ? ` · ${profile.address}` : ` · ${businessContact.addressLocality}`}</p>
      {profile?.verified && profile.openingHours ? <p>{profile.openingHours}</p> : null}
      <p><Link href="/ras-al-khaimah">{ar ? 'الموقع وأوقات العمل' : 'Location and opening hours'}</Link> · <Link href="/contact">{ar ? 'اتصل بنا' : 'Contact us'}</Link> · <Link href="/">{ar ? 'الصفحة الرئيسية' : 'Home'}</Link></p></div>
  </section>;
}
