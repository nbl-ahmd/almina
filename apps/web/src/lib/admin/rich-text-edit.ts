/** Pure text edits behind the formatting buttons of the product text editor. */
export type Edit = { value: string; start: number; end: number };

/** Wraps the selection in `**`, or removes them when the selection is already bold. */
export function toggleBold(value: string, start: number, end: number): Edit {
  const before = value.slice(0, start), chosen = value.slice(start, end), after = value.slice(end);
  if (before.endsWith('**') && after.startsWith('**')) return { value: before.slice(0, -2) + chosen + after.slice(2), start: start - 2, end: end - 2 };
  if (chosen.length > 4 && chosen.startsWith('**') && chosen.endsWith('**')) return { value: before + chosen.slice(2, -2) + after, start, end: end - 4 };
  return { value: `${before}**${chosen}**${after}`, start: start + 2, end: end + 2 };
}

/** Applies a line prefix to every line the selection touches; applying it again removes it. */
export function toggleLines(value: string, start: number, end: number, kind: 'heading' | 'bullet' | 'number'): Edit {
  const from = value.lastIndexOf('\n', start - 1) + 1;
  const next = value.indexOf('\n', end);
  const to = next === -1 ? value.length : next;
  const lines = value.slice(from, to).split('\n');
  const own = { heading: /^#{1,3}\s+/, bullet: /^[•*-]\s+/, number: /^\d{1,2}[.)]\s+/ }[kind];
  const any = /^(#{1,3}|[•*-]|\d{1,2}[.)])\s+/;
  const remove = lines.filter(line => line.trim()).every(line => own.test(line));
  let count = 0;
  const changed = lines.map(line => {
    if (!line.trim()) return line;
    const plain = line.replace(any, '');
    if (remove) return plain;
    count += 1;
    return `${kind === 'heading' ? '## ' : kind === 'bullet' ? '- ' : `${count}. `}${plain}`;
  }).join('\n');
  return { value: value.slice(0, from) + changed + value.slice(to), start: from, end: from + changed.length };
}
