import { sensitiveName } from '../analytics/policy';

/** What a visitor was looking for when they reached a page that no longer exists. Pure, so every rule is testable.
 *  The words come from the address in the browser, so they are cleaned to letters, digits and spaces before use anywhere. */
export type MissingSection = 'products' | 'brands' | 'categories' | 'offers' | 'other';
export type MissingTerm = { section: MissingSection; term: string };
export type AssistedItem = { name: string; nameAr?: string | undefined };

const sections: Record<string, MissingSection> = { products: 'products', brands: 'brands', categories: 'categories', shop: 'categories',
  offers: 'offers', routines: 'other', collections: 'other', 'health-guides': 'other', pages: 'other', productdetails: 'products' };

const clean = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ').slice(0, 60).trim();

/** The product or brand named by an address such as /brands/viagra or /products/viagra-50-mg--PD6589, or null when it names nothing readable. */
export function missingTerm(pathname: string): MissingTerm | null {
  let parts: string[];
  try { parts = pathname.split('?')[0]!.split('/').filter(Boolean).map(part => decodeURIComponent(part)); } catch { return null; }
  if (parts[0] === 'ar') parts = parts.slice(1);
  const section = parts[0] ? sections[parts[0]] : undefined;
  const last = parts.length >= 2 ? parts.at(-1) : undefined;
  if (!section || !last) return null;
  // Product and category addresses end in an identifier after two hyphens; it is not something a shopper would say.
  const words = clean(last.replace(/--[A-Za-z0-9]+$/, ''));
  if (words.length < 2 || /^[\d ]+$/.test(words) || /^[a-f0-9]{24}$/i.test(last)) return null;
  return { section, term: words };
}

const tokens = (value: string) => clean(value).split(' ').filter(Boolean);

/** The staff-listed item a name or address refers to: all of its words appear together, in order. "viagra" matches "viagra 50 mg 30 tablets". */
export function matchAssisted(term: string, items: readonly AssistedItem[]): AssistedItem | undefined {
  const words = tokens(term);
  return items.find(item => [item.name, item.nameAr ?? ''].some(name => {
    const wanted = tokens(name);
    return wanted.length > 0 && words.some((_, start) => wanted.every((word, offset) => words[start + offset] === word));
  }));
}

export const cleanTerm = clean;
const capital = (value: string) => value.charAt(0).toLocaleUpperCase() + value.slice(1);
export const displayTerm = (term: string) => capital(term);

/** The WhatsApp message a visitor sends. The term has been cleaned already; without one the message is general. */
export function assistMessage(locale: 'en' | 'ar', term: string | null | undefined, reason: 'missing' | 'search' | 'stock' = 'missing'): string {
  const word = term ? clean(term) : '';
  if (locale === 'ar') {
    if (!word) return 'مرحباً صيدلية المينا، لم أجد ما أبحث عنه في موقعكم. هل يمكنكم مساعدتي؟';
    return reason === 'stock' ? `مرحباً صيدلية المينا، هل يتوفر ${word}؟` : `مرحباً صيدلية المينا، كنت أبحث عن ${word} في موقعكم. هل يمكنكم مساعدتي؟`;
  }
  if (!word) return "Hi Al Mina Pharmacy, I couldn't find what I was looking for on your site. Could you assist me?";
  return reason === 'stock' ? `Hi Al Mina Pharmacy, is ${word} available?` : `Hi, I was looking for ${word} on your site, could you assist me?`;
}

/** The only form of the words that reaches analytics: short, letters and digits, so no address, number or message text.
 *  Empty for pharmacist-listed items and for names the analytics policy already withholds (health conditions, intimate use): those are
 *  counted by section only, and Search Console shows which medicine addresses get views. */
export function analyticsTerm(term: string, listed?: AssistedItem): string {
  const words = clean(term);
  return listed || sensitiveName.test(words) ? '' : words;
}
