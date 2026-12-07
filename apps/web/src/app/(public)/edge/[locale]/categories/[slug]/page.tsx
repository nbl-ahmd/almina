import { CategoryPage, categoryMetadata } from '../../../../../../components/category-page';
type Props = { params: Promise<{ locale: string; slug: string }> };
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
// Pages with price and stock tiles are regenerated sooner than the rest; staff saves also purge them at once.
export const revalidate = 60;
// Nothing is built ahead: each known address is rendered on its first visit. The proxy only sends known addresses here.
export function generateStaticParams() { return []; }
export async function generateMetadata({ params }: Props) { return categoryMetadata((await params).slug, {}, true); }
// No query string: a request with a listing key (page, sort, filters, ...) is not served from this twin (see lib/public-cache.ts).
export default async function CachedCategoryPage({ params }: Props) { return <CategoryPage slug={(await params).slug} query={{}} shared />; }
