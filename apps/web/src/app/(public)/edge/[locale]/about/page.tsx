import { AboutPage } from '../../../../../components/about-page';
import { aboutMetadata } from '../../../../../lib/server/seo';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() {
  return aboutMetadata();
}
export default function CachedAboutPage() { return <AboutPage />; }
