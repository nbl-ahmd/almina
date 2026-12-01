import { categoryMenu } from '../../../lib/server/category-menu';
import { categoryMenuCache } from '../../../lib/catalog/category-menu';

const refused = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
/** Public names, addresses and pictures for the category menu. One exact address per language, so it can be reused. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams, locale = params.get('locale');
  if (params.size !== 1 || (locale !== 'en' && locale !== 'ar')) return refused(400, 'Invalid request');
  try { return Response.json(await categoryMenu(locale), { headers: { 'Cache-Control': categoryMenuCache, 'X-Robots-Tag': 'noindex' } }); }
  catch { return refused(503, 'Categories are unavailable'); }
}
