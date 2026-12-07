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
const suffixLength = ` | ${siteName}`.length;
/** The richest title that keeps the whole result, with the site suffix, near 70 characters. */
export function productTitle(name: string, optionLabel = '', staff = '') {
  // A title staff actually edited (not just the name plus the site suffix) is kept as written.
  const edited = staff.replace(/\s*\|\s*Al Mina Pharmacy\s*$/i, '').trim();
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');
  // Compared on letters and digits only, so spacing, punctuation or an appended size do not make an import look hand-written.
  if (edited && !plain(edited).startsWith(plain(name)) && !plain(name).startsWith(plain(edited))) return edited;
  const base = seoProductName(name);
  const labelled = optionLabel && !base.toLowerCase().includes(optionLabel.toLowerCase()) ? `${base} — ${optionLabel}` : base;
  // Long supplier names cannot fit; "Buy … Online" still tells a shopper and a link preview what the page is.
  for (const [candidate, limit] of [[`Buy ${labelled} Online in Ras Al Khaimah`, 72], [`Buy ${labelled} Online`, 82]] as const)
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
  return clip(`Buy ${name}${label}${brand} online from Al Mina Pharmacy in Ras Al Khaimah, UAE. Shop ${input.category} with delivery and branch help. Check price and stock.`, 160);
}
