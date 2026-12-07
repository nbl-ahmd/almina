import { TermsPage, termsMetadata } from '../../../components/terms-page';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) { return termsMetadata(await searchParams); }
export default function TermsRoute() { return <TermsPage />; }
