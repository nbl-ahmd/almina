/**
 * Product text format: plain text with a small Markdown subset.
 *
 *   paragraphs      separated by a blank line
 *   **bold**        inline, no nesting
 *   ## Heading      also `# ` and `### `
 *   - item          also `* ` and `• `, a bulleted list
 *   1. item         a numbered list
 *
 * The stored value stays plain text: imports, exports and every older description already read as valid input, and nothing is
 * ever interpreted as HTML. Renderers build elements from this tree, so markup typed by staff is shown as text.
 */
export type RichInline = { bold: boolean; text: string };
export type RichBlock =
  | { type: 'paragraph'; lines: RichInline[][] }
  | { type: 'heading'; level: 3 | 4; text: RichInline[] }
  | { type: 'list'; ordered: boolean; items: RichInline[][] };

/** Lines that older descriptions used as section headings without any marker. Only a whole line counts, with or without a final colon. */
const legacyHeadings = new Set(['key benefits', 'benefits', 'key features', 'suitable for', 'pack details', 'product details', 'overview', 'description',
  'how to use', 'directions', 'ingredients', 'key ingredients', 'precautions', 'warnings', 'storage', 'choosing your product', 'before ordering', 'frequently asked questions', 'faqs']);
const legacyHeading = (line: string) => { const text = line.trim().replace(/\s*:$/, ''); return legacyHeadings.has(text.toLowerCase()) ? text : null; };
const questionsHeading = /^(?:frequently asked questions|faqs?)$/i;
const bold = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g;
const heading = /^#{1,3}(?=\s)/;
const bullet = /^\s{0,3}[•*-]\s+(\S.*)$/;
const numbered = /^\s{0,3}\d{1,2}[.)]\s+(\S.*)$/;

export function parseInline(text: string): RichInline[] {
  const parts: RichInline[] = [];
  let last = 0;
  for (const match of text.matchAll(bold)) {
    if (match.index > last) parts.push({ bold: false, text: text.slice(last, match.index) });
    parts.push({ bold: true, text: match[1]! });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ bold: false, text: text.slice(last) });
  return parts;
}

export function parseRichText(source: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: RichInline[][] } | null = null;
  /** Under an unmarked "Frequently Asked Questions" line, each line ending in a question mark is a question and the lines after it the answer. */
  let questions = false;
  const closeParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', lines: paragraph.map(parseInline) });
    paragraph = [];
  };
  const closeList = () => {
    if (list) blocks.push({ type: 'list', ...list });
    list = null;
  };
  const close = () => { closeParagraph(); closeList(); };

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { close(); continue; }
    const mark = heading.exec(line.trim());
    if (mark && line.trim().slice(mark[0].length).trim()) {
      close(); questions = false;
      blocks.push({ type: 'heading', level: mark[0].length === 3 ? 4 : 3, text: parseInline(line.trim().slice(mark[0].length).trim()) });
      continue;
    }
    const legacy = legacyHeading(line);
    if (legacy) {
      close(); questions = questionsHeading.test(legacy);
      blocks.push({ type: 'heading', level: 3, text: [{ bold: false, text: legacy }] });
      continue;
    }
    if (questions && /\?$/.test(line)) {
      close();
      blocks.push({ type: 'heading', level: 4, text: parseInline(line.trim()) });
      continue;
    }
    // A closing "Note:" belongs to the product, not to the last answer.
    if (questions && /^note:/i.test(line.trim())) { close(); questions = false; }
    const item = bullet.exec(line), count = item ? null : numbered.exec(line);
    if (item || count) {
      closeParagraph();
      const ordered = !item;
      if (list && list.ordered !== ordered) closeList();
      list ??= { ordered, items: [] };
      list.items.push(parseInline((item ?? count)![1]!));
      continue;
    }
    closeList();
    paragraph.push(line);
  }
  close();
  return blocks;
}

const flat = (parts: RichInline[]) => parts.map(part => part.text).join('');

/** The same text with every marker removed, for places that cannot show formatting: structured data, product feeds,
 *  one-line warnings and previews. Paragraphs are separated by a blank line and list items start on their own line. */
export function richTextToPlain(source: string): string {
  return parseRichText(source).map(block => {
    if (block.type === 'heading') return flat(block.text);
    if (block.type === 'list') return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '•'} ${flat(item)}`).join('\n');
    return block.lines.map(flat).join('\n');
  }).join('\n\n');
}
