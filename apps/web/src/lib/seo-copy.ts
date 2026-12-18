import type { GrowthPage } from '@almina/contracts';
import { brandSlug } from './catalog/merchandising';
import { siteName } from './seo';

/**
 * Search-result and link-preview copy built from the real catalogue fields.
 * Staff-written SEO fields win when they say something specific; boilerplate from old imports does not.
 */
// The four templates found on production product pages (audit crawl, 784 products) plus the code's own old fallback.
const GENERIC = /view the listed size|model and pack details|view pack details and shop|(?:view|explore) product details at al mina pharmacy|explore .* in .* at al mina pharmacy/i;
/** Abbreviations found in imported supplier names. Used for metadata only; the catalogue name itself is never rewritten. */
const NAME_FIXES: [RegExp, string][] = [
  [/\bFrg\.?\s+Free\b/gi, 'Fragrance Free'], [/\bFrg\b/gi, 'Fragrance'], [/\bCeraVe\s+Thera\b/gi, 'CeraVe Therapeutic'],
];
export function seoProductName(name: string) {
  return NAME_FIXES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), name).replace(/\s+/g, ' ').trim();
}
/** An imported title that only abbreviates the product name ("Nf Vigormax Plus 60 S" for "Natural Fervor Vigormax Plus … 60's")
 *  says less than the name itself and carries no price or place, so it must not outrank the generated title. A title staff really
 *  wrote is long enough to add something, or uses words the name does not. */
function isShortenedName(title: string, name: string) {
  const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const known = new Set(words(name));
  const own = words(title).filter(word => word.length > 2 && !known.has(word));
  return own.length === 0 && title.length < name.length;
}
const suffixLength =` | ${siteName}`.length;
/** The richest title that keeps the whole result, with the site suffix, near 70 characters. */
export function productTitle(name: string, optionLabel = '', staff = '') {
  // A title staff actually edited (not just the name plus the site suffix) is kept as written.
  const edited = staff.replace(/\s*\|\s*Al Mina Pharmacy\s*$/i, '').trim();
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');
  // Compared on letters and digits only, so spacing, punctuation or an appended size do not make an import look hand-written.
  if (edited && !plain(edited).startsWith(plain(name)) && !plain(name).startsWith(plain(edited)) && !isShortenedName(edited, name)) return edited;
  const base = seoProductName(name);
  const labelled = optionLabel && !base.toLowerCase().includes(optionLabel.toLowerCase()) ? `${base} — ${optionLabel}` : base;
  // Long supplier names cannot fit; "Buy … Online" still tells a shopper and a link preview what the page is.
  for (const [candidate, limit] of [[`Buy ${labelled} Online in UAE`, 76], [`Buy ${labelled} Online`, 82]] as const)
    if (candidate.length + suffixLength <= limit) return candidate;
  return labelled;
}
function clip(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 0) || cut.length).replace(/[,;:.\s-]+$/, '')}…`;
}
export function productDescription(input: { name: string; brand?: string | undefined; category: string; optionLabel?: string | undefined; staff?: string | undefined }) {
  const staff = (input.staff ?? '').replace(/\s+/g, ' ').trim();
  if (staff.length >= 70 && !GENERIC.test(staff)) return clip(staff, 160);
  const name = seoProductName(input.name);
  const label = input.optionLabel && !name.toLowerCase().includes(input.optionLabel.toLowerCase()) ? ` (${input.optionLabel})` : '';
  const brand = input.brand && !name.toLowerCase().includes(input.brand.toLowerCase()) ? ` by ${input.brand}` : '';
  return clip(`Buy ${name}${label}${brand} online in the UAE from Al Mina Pharmacy, Ras Al Khaimah. Shop ${input.category} with delivery and branch help. Check price and stock.`, 160);
}

/** The search description of a brand page nobody has rewritten. */
export const brandDescription = (name: string) => `Buy ${name} products online at Al Mina Pharmacy, Ras Al Khaimah, with UAE delivery. Compare current prices and pack sizes.`;

/** Search title and description for an English brand page. A saved page whose title is only the brand's name, or whose
 *  description is the starting text we once filled in, counts as not rewritten; staff wording is kept. */
export function brandSearchCopy(page: Pick<GrowthPage, 'title' | 'description' | 'slug' | 'revision'>) {
  const nameOnly = page.revision === 0 || brandSlug(page.title) === page.slug;
  const starter = page.revision === 0 || page.description === `Shop ${page.title} products at Al Mina Pharmacy in Ras Al Khaimah. Compare current prices, pack sizes and availability.`
    || page.description === brandDescription(page.title);
  return {
    title: nameOnly ? `Buy ${page.title} Products Online in UAE & Ras Al Khaimah` : page.title,
    description: starter ? brandDescription(page.title).slice(0, 320) : page.description,
  };
}
