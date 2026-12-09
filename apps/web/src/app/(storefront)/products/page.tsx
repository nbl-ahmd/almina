import { metadataFor } from '../../../lib/server/seo';
import { CatalogLoading } from '../../../components/catalog-loading';
import { Suspense } from 'react';
import { CatalogList, type SearchParams } from '../../../components/catalog-list';
export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }) { return metadataFor('Shop Pharmacy, Skincare & Baby Care Online', 'Browse healthcare, skincare, baby care, vitamins and personal care products at Al Mina Pharmacy, Ras Al Khaimah. Order online with delivery.', '/products', await searchParams); }
export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) { return <Suspense fallback={<CatalogLoading title="All products" tall />}><CatalogList title="All products" params={await searchParams} /></Suspense>; }
