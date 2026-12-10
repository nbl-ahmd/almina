import Link from './app-link';
import type { Locale } from '../lib/i18n';
import { localName, nodeHref, offeredSections, type CategoryTree } from '../lib/catalog/taxonomy';

const link = 'inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline md:min-h-8';

/** Every stocked section and subcategory in one place, so shoppers and search engines reach any of them in one step from the
 *  categories page. The browser above shows only one main category at a time. */
export function CategoryIndex({ tree, locale }: { tree: CategoryTree; locale: Locale }) {
  const groups = tree.mains.map(main => ({ main, sections: offeredSections(main.sections) })).filter(group => group.sections.length);
  if (!groups.length) return null;
  const heading = locale === 'ar' ? 'جميع الأقسام' : 'All categories';
  return <section className="mt-8 rounded-2xl border bg-white p-5 md:p-7" aria-labelledby="category-index-heading">
    <h2 id="category-index-heading" className="mb-4 text-xl font-semibold">{heading}</h2>
    <div className="gap-8 sm:columns-2 lg:columns-4">
      {groups.map(({ main, sections }) => <div key={main._id} className="mb-6 break-inside-avoid">
        <h3 className="mb-1 text-base font-bold"><Link className={link} href={nodeHref(main)}>{localName(main, locale)}</Link></h3>
        <ul className="m-0 list-none p-0">
          {sections.map(section => <li key={section._id}>
            <Link className={`${link} font-medium`} href={nodeHref(section)}>{localName(section, locale)}</Link>
            {section.subcategories.length ? <ul className="m-0 list-none ps-3">
              {section.subcategories.map(item => <li key={item._id}><Link className={link} href={nodeHref(item)}>{localName(item, locale)}</Link></li>)}
            </ul> : null}
          </li>)}
        </ul>
      </div>)}
    </div>
  </section>;
}
