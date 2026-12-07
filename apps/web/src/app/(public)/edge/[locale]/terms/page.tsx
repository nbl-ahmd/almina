import { TermsPage, termsMetadata } from '../../../../../components/terms-page';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() { return termsMetadata(); }
export default function CachedTermsPage() { return <TermsPage />; }
