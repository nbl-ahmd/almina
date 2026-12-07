import { GrowthLanding, growthMetadata } from '../../../../../../components/growth-landing';
type Props = { params: Promise<{ locale: string; slug: string }> };
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 60;
export function generateStaticParams() { return []; }
export async function generateMetadata({ params }: Props) { return growthMetadata('brand', (await params).slug, 'en', true); }
export default async function CachedBrandPage({ params }: Props) { return <GrowthLanding kind="brand" slug={(await params).slug} shared />; }
