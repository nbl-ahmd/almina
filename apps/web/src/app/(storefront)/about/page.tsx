import { AboutPage } from '../../../components/about-page';
import { metadataFor } from '../../../lib/server/seo';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) {
  return metadataFor('About Al Mina Pharmacy', 'Find pharmacy, skincare and everyday care products from Al Mina Pharmacy in Ras Al Khaimah.', '/about', await searchParams);
}
export default function AboutRoute() { return <AboutPage />; }
