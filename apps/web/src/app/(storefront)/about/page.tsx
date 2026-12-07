import { AboutPage } from '../../../components/about-page';
import { aboutMetadata } from '../../../lib/server/seo';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) {
  return aboutMetadata(await searchParams);
}
export default function AboutRoute() { return <AboutPage />; }
