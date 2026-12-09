import { Suspense } from 'react';
import { CatalogLoading } from '../../../components/catalog-loading';
import { CatalogList, type SearchParams } from '../../../components/catalog-list';
export const metadata = { title: 'Search', robots: { index: false, follow: true } };
export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) { return <Suspense fallback={<CatalogLoading title="Search" tall />}><CatalogList title="Search" path="/search" params={await searchParams} /></Suspense>; }
