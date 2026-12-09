import { Suspense } from 'react';
import { CatalogLoading } from '../../../components/catalog-loading';
import { metadataFor } from '../../../lib/server/seo';
import { CatalogList, type SearchParams } from '../../../components/catalog-list';
export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }) { return metadataFor('Pharmacy Offers & Deals in Ras Al Khaimah', 'Current offers and sale prices on skincare, baby care, vitamins and health products at Al Mina Pharmacy, Ras Al Khaimah.', '/offers', await searchParams); }
export default async function OffersPage({ searchParams }: { searchParams: Promise<SearchParams> }) { return <Suspense fallback={<CatalogLoading title="Offers" tall />}><CatalogList title="Offers" path="/offers" offers params={await searchParams} /></Suspense>; }
