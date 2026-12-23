import { ContactPage } from '../../../components/contact-page';
import { metadataFor } from '../../../lib/server/seo';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) {
  return metadataFor('Contact Al Mina Pharmacy, Ras Al Khaimah', 'Call or WhatsApp Al Mina Pharmacy in Ras Al Khaimah for product, delivery and order enquiries. Find branch phone numbers and directions.', '/contact', await searchParams);
}
export default function ContactRoute() { return <ContactPage />; }
