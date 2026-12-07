import { PrivacyPage, privacyMetadata } from '../../../components/privacy-page';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) { return privacyMetadata(await searchParams); }
export default function PrivacyRoute() { return <PrivacyPage />; }
