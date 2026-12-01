import { notFound } from 'next/navigation';
import { Breadcrumb } from '../../../../components/storefront';
import { CategoryBrowser } from '../../../../components/category-browser';
import { getCategoryArtwork, getCategoryTree } from '../../../../lib/server/catalog';
import { getLocale } from '../../../../lib/server/i18n';
import { metadataFor } from '../../../../lib/server/seo';
import type { Query } from '../../../../lib/seo';

export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) {
  return metadataFor('More categories', 'More healthcare and care categories at Al Mina Pharmacy.', '/categories/more', await searchParams);
}
/** Sections that are not in a main category yet, so every category stays reachable from the rail. */
export default async function MoreCategoriesPage() {
  const [tree, photos, locale] = await Promise.all([getCategoryTree(), getCategoryArtwork().catch(() => new Map<string, string>()), getLocale()]);
  if (!tree.mains.length || !tree.unplaced.length) notFound();
  const text = (en: string, ar: string) => locale === 'ar' ? ar : en;
  return <><Breadcrumb title={text('More categories', 'فئات أخرى')} parents={[{ name: text('Categories', 'الفئات'), path: '/categories' }]} />
    <CategoryBrowser tree={tree} selected={null} photos={photos} locale={locale} /></>;
}
