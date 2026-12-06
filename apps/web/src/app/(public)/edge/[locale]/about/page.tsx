import { AboutPage } from '../../../../../components/about-page';
import { metadataFor } from '../../../../../lib/server/seo';
// Fails the build if anything under this page starts reading the request, rather than silently becoming per-request again.
export const dynamic = 'error';
export const revalidate = 300;
export function generateMetadata() {
  return metadataFor('About Al Mina Pharmacy', 'Find pharmacy, skincare and everyday care products from Al Mina Pharmacy in Ras Al Khaimah.', '/about');
}
export default function CachedAboutPage() { return <AboutPage />; }
