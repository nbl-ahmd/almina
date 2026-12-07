import { HomePage, homeMetadata } from '../../components/home-page';
import type { Query } from '../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) { return homeMetadata(await searchParams); }
export default async function HomeRoute({ searchParams }: { searchParams: Promise<Query> }) {
  // ?preview=layout shows the saved draft from Website & growth → Homepage, for signed-in admins only.
  return <HomePage preview={(await searchParams).preview === 'layout'} />;
}
