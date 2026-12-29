import Link from './app-link';
import type { Locale } from '../lib/i18n';
import { localName, nodeHref, offeredSections, type CategoryTree } from '../lib/catalog/taxonomy';

/** Every stocked section and subcategory in one place, so shoppers and search engines reach any of them in one step from the
 *  categories page. The browser above shows only one main category at a time. */
export function CategoryIndex({ tree, locale }: { tree: CategoryTree; locale: Locale }) {
  const groups = tree.mains.map(main => ({ main, sections: offeredSections(main.sections) })).filter(group => group.sections.length);
  if (!groups.length) return null;
  const heading = locale === 'ar' ? 'جميع الأقسام' : 'All categories';
  return <section className="category-index" aria-labelledby="category-index-heading">
    <h2 id="category-index-heading" className="section-title">{heading}</h2>
    <div className="category-index-groups">
      {groups.map(({ main, sections }) => <div key={main._id}>
        <h3><Link href={nodeHref(main)}>{localName(main, locale)}</Link></h3>
        <ul>
          {sections.map(section => <li key={section._id}>
            <Link href={nodeHref(section)}>{localName(section, locale)}</Link>
            {section.subcategories.length ? <ul>
              {section.subcategories.map(item => <li key={item._id}><Link href={nodeHref(item)}>{localName(item, locale)}</Link></li>)}
            </ul> : null}
          </li>)}
        </ul>
      </div>)}
    </div>
  </section>;
}
