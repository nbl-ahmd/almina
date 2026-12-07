import { ShippingPage, shippingMetadata } from '../../../components/shipping-page';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) { return shippingMetadata(await searchParams); }
export default function ShippingRoute() { return <ShippingPage />; }
