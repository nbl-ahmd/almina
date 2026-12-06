import Link from './app-link';
import { parseSeoBody, seoParts, type SeoBlock } from '../lib/catalog/category-seo';

function Inline({ text }: { text: string }) {
  return <>{seoParts(text).map((part, index) => typeof part === 'string' ? part : <Link key={index} className="underline underline-offset-4" href={part.href}>{part.text}</Link>)}</>;
}
/** Page copy written by staff, rendered as React elements (never HTML). */
export function SeoCopy({ blocks, heading, className = '' }: { blocks: SeoBlock[]; heading?: string; className?: string }) {
  if (!blocks.length) return null;
  return <section className={`category-seo-copy rounded-2xl border bg-white p-5 md:p-7 ${className}`}>
    {heading ? <h2 className="mb-3 text-xl">{heading}</h2> : null}
    {blocks.map((block, index) => block.type === 'h' ? <h3 key={index} className="mb-2 mt-4 text-base font-semibold">{block.text}</h3>
      : block.type === 'ul' ? <ul key={index} className="my-3 max-w-prose list-disc ps-5 text-sm leading-7">{block.items.map((item, position) => <li key={position}><Inline text={item} /></li>)}</ul>
      : <p key={index} className="my-2 max-w-prose text-sm leading-7"><Inline text={block.text} /></p>)}
  </section>;
}
export { parseSeoBody };
export function RelatedCategories({ title, links }: { title: string; links: { name: string; href: string }[] }) {
  if (!links.length) return null;
  return <nav className="category-related mt-6" aria-label={title}><h2 className="mb-3 text-lg">{title}</h2>
    <div className="flex flex-wrap gap-2">{links.map(link => <Link key={link.href} className="qc-chip" href={link.href}>{link.name}</Link>)}</div></nav>;
}
