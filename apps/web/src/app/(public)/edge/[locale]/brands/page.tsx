import { BrandsPage, brandsMetadata } from '../../../../../components/brands-page';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() { return brandsMetadata(); }
export default function CachedBrandsPage() { return <BrandsPage strict />; }
