import { parseRichText, type RichInline } from '@almina/contracts/rich-text';

const inline = (parts: RichInline[]) => parts.map((part, index) => part.bold ? <strong key={index}>{part.text}</strong> : part.text);

/** Product text as elements. Built from the parsed tree only, so markup typed into a field is shown as text and never run.
 *  Headings start at h3 because the page already has its own h2. Shared by the storefront and the admin preview. */
export function RichText({ text, className = 'product-prose space-y-5 text-sm leading-7 wrap-anywhere' }: { text: string; className?: string }) {
  return <div className={className}>
    {parseRichText(text).map((block, index) => {
      if (block.type === 'heading') {
        const Tag = block.level === 3 ? 'h3' : 'h4';
        return <Tag key={index} className={`m-0 mb-2 font-bold ${block.level === 3 ? 'text-base' : 'text-sm'}`}>{inline(block.text)}</Tag>;
      }
      if (block.type === 'list') {
        const List = block.ordered ? 'ol' : 'ul';
        return <List key={index} className={`m-0 space-y-1 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
          {block.items.map((item, position) => <li key={position}>{inline(item)}</li>)}
        </List>;
      }
      return <p key={index} className="m-0 whitespace-pre-wrap">{block.lines.map((line, position) => <span key={position}>{position ? '\n' : ''}{inline(line)}</span>)}</p>;
    })}
  </div>;
}
