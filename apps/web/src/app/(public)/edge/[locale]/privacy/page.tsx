import { PrivacyPage, privacyMetadata } from '../../../../../components/privacy-page';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() { return privacyMetadata(); }
export default function CachedPrivacyPage() { return <PrivacyPage />; }
