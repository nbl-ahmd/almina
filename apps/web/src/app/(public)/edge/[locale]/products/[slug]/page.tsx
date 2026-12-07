import { ProductPage, productMetadata } from '../../../../../../components/product-page';
type Props = { params: Promise<{ locale: string; slug: string }> };
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
// Prices and stock are on this page: a minute, on top of the purge when staff or an order changes them.
export const revalidate = 60;
export function generateStaticParams() { return []; }
export async function generateMetadata({ params }: Props) { return productMetadata((await params).slug, {}); }
export default async function CachedProductPage({ params }: Props) { return <ProductPage slug={(await params).slug} query={{}} />; }
