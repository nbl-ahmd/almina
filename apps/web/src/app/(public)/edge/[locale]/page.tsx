import { HomePage, homeMetadata } from '../../../../components/home-page';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
// The home page carries price and stock tiles: regenerated every minute, and purged at once by staff saves and orders.
export const revalidate = 60;
export function generateMetadata() { return homeMetadata(); }
// No query string: ?preview=layout (the admin's draft) is not served from this twin (see lib/public-cache.ts).
export default function CachedHomePage() { return <HomePage />; }
