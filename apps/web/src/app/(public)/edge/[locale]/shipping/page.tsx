import { ShippingPage, shippingMetadata } from '../../../../../components/shipping-page';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() { return shippingMetadata(); }
export default function CachedShippingPage() { return <ShippingPage strict />; }
