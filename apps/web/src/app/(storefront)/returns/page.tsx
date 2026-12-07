import { ReturnsPage, returnsMetadata } from '../../../components/returns-page';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) { return returnsMetadata(await searchParams); }
export default function ReturnsRoute() { return <ReturnsPage />; }
