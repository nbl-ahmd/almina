import type { TaxonomySeo } from '@almina/contracts';

/** Search-page copy staff write for a category page. Everything here is pure so the admin preview and the shop agree. */
export const brandSuffix = ' | Al Mina Pharmacy';
export type SeoBlock = { type: 'p'; text: string } | { type: 'h'; text: string } | { type: 'ul'; items: string[] };
export type SeoPart = string | { text: string; href: string };

/** Paragraphs separated by blank lines, `## ` headings and `- ` lists. Anything else is a paragraph. Never HTML. */
export function parseSeoBody(body: string | undefined): SeoBlock[] {
  const blocks: SeoBlock[] = [];
  for (const chunk of (body ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = chunk.split('\n').map(line => line.trim()).filter(Boolean);
    if (!lines.length) continue;
    let paragraph: string[] = [], list: string[] = [];
    const flush = () => {
      if (paragraph.length) blocks.push({ type: 'p', text: paragraph.join(' ') });
      if (list.length) blocks.push({ type: 'ul', items: list });
      paragraph = []; list = [];
    };
    for (const line of lines) {
      if (/^##\s+/.test(line)) { flush(); blocks.push({ type: 'h', text: line.replace(/^##\s+/, '') }); }
      else if (/^-\s+/.test(line)) { if (paragraph.length) flush(); list.push(line.replace(/^-\s+/, '')); }
      else { if (list.length) flush(); paragraph.push(line); }
    }
    flush();
  }
  return blocks;
}
/** Splits text into plain parts and links to the shop's own pages. Anything that is not a `/path` link stays as text. */
export function seoParts(text: string): SeoPart[] {
  const parts: SeoPart[] = [];
  let last = 0;
  for (const match of text.matchAll(/\[([^\]]{1,120})\]\((\/(?!\/)[^\s)]{0,300})\)/g)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ text: match[1]!, href: match[2]! });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
/** Staff text if any, otherwise the generated default. An empty or blank field never replaces the default. */
export function seoOr(value: string | undefined, fallback: string) { return value?.trim() ? value.trim() : fallback; }
export function seoSummary(seo: TaxonomySeo | undefined, defaults: { title: string; description: string; h1: string }) {
  return { title: seoOr(seo?.title, defaults.title), description: seoOr(seo?.description, defaults.description), h1: seoOr(seo?.h1, defaults.h1), body: parseSeoBody(seo?.body) };
}
/** What a search result for the page would look like, with the lengths staff should watch. */
export const seoLengths = { title: 60, description: 155 } as const;
export function searchPreview(title: string, description: string, origin: string, path: string) {
  const shown = title.endsWith(brandSuffix) ? title : title + brandSuffix;
  const clip = (value: string, max: number) => value.length > max ? value.slice(0, max - 1).trimEnd() + '…' : value;
  return { title: clip(shown, seoLengths.title + 3), description: clip(description, seoLengths.description), url: origin.replace(/^https?:\/\//, '') + path, titleLength: shown.length, descriptionLength: description.length };
}
