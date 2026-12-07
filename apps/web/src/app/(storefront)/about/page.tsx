import { AboutPage } from '../../../components/about-page';
import { metadataFor } from '../../../lib/server/seo';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) {
  return metadataFor('About Al Mina Pharmacy, Ras Al Khaimah', 'Al Mina Pharmacy is a Ras Al Khaimah pharmacy with four branches and online ordering for health, skincare, baby care and everyday essentials.', '/about', await searchParams);
}
export default function AboutRoute() { return <AboutPage />; }
