import 'server-only';
import { getWebEnvironment } from './env';
import { pageMetadata, type Query } from '../seo';
export function metadataFor(title: string, description: string, path: string, query: Query = {}, image?: string) {
  const env = getWebEnvironment();
  return pageMetadata(env.WEB_ORIGIN, env.APP_ENV === 'production', title, description, path, query, image);
}
/** One definition for both About routes (per-request and cacheable twin), so they cannot serve different titles. */
export function aboutMetadata(query: Query = {}) {
  return metadataFor('About Al Mina Pharmacy, Ras Al Khaimah', 'Al Mina Pharmacy is a Ras Al Khaimah pharmacy with four branches and online ordering for health, skincare, baby care and everyday essentials.', '/about', query);
}
