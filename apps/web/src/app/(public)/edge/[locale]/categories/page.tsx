import { CategoriesPage, categoriesMetadata } from '../../../../../components/categories-page';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() { return categoriesMetadata(); }
// No query string: a request with ?group= is not served from this twin (see lib/public-cache.ts).
export default function CachedCategoriesPage() { return <CategoriesPage query={{}} strict />; }
