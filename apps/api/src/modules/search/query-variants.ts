import type { SearchSynonym } from '@almina/contracts/search';
import { normalizeSearch } from './query-normalizer.js';
import { expandSynonyms } from './synonyms.js';

/** Everyday pharmacy words that shoppers type both as one word and as two ("toothpaste" / "tooth paste"), and that products
 *  are catalogued either way. Each pair is searched in both spellings. Anything not listed is still joined (see below). */
export const compoundWords: ReadonlyArray<readonly [string, string]> = [
  ['tooth', 'paste'], ['tooth', 'brush'], ['tooth', 'pick'], ['mouth', 'wash'], ['mouth', 'guard'], ['hand', 'wash'], ['face', 'wash'],
  ['body', 'wash'], ['sun', 'screen'], ['sun', 'block'], ['eye', 'drops'], ['ear', 'drops'], ['nose', 'drops'], ['lip', 'balm'],
  ['band', 'aid'], ['pain', 'killer'], ['multi', 'vitamin'], ['thermo', 'meter'], ['gluco', 'meter'], ['nail', 'polish'], ['after', 'sun'],
  ['hair', 'brush'], ['hair', 'spray'], ['bed', 'wetting'], ['sun', 'tan'], ['skin', 'care'], ['hair', 'care'], ['baby', 'sitter'],
];
const word = /^[a-z]{2,}$/;
const keepsS = /(?:ss|us|is)$/;
/** "pastes" to "paste", "brushes" to "brush". Catalogue names are stored singular far more often than plural. */
function singular(token: string) {
  if (!word.test(token) || token.length < 4 || keepsS.test(token)) return token;
  if (/(?:ches|shes|xes|zes|sses)$/.test(token)) return token.slice(0, -2);
  return token.endsWith('s') ? token.slice(0, -1) : token;
}

/** Other ways the shopper may have meant the same words: singular forms, adjacent words run together ("tooth paste" to
 *  "toothpaste"), and listed one-word compounds pulled apart ("toothpaste" to "tooth paste"). Only plain Latin words are
 *  touched; numbers, sizes, codes and Arabic are left exactly as typed. The caller searches these only after the typed
 *  query found nothing, so they can add results but never push the typed query's own results down. */
export function queryVariants(query: string): string[] {
  const normalized = normalizeSearch(query);
  if (!normalized || /\d/.test(normalized)) return [];
  const base = normalized.split(' ');
  if (base.length > 6) return [];
  const bases = [base, base.map(singular)];
  const out = new Set<string>();
  for (const tokens of bases) {
    out.add(tokens.join(' '));
    for (let i = 0; i < tokens.length - 1; i++) {
      if (word.test(tokens[i]!) && word.test(tokens[i + 1]!)) out.add([...tokens.slice(0, i), tokens[i]! + tokens[i + 1]!, ...tokens.slice(i + 2)].join(' '));
    }
    for (const [first, second] of compoundWords) {
      const joined = first + second;
      const at = tokens.indexOf(joined);
      if (at >= 0) out.add([...tokens.slice(0, at), first, second, ...tokens.slice(at + 1)].join(' '));
    }
  }
  out.delete(normalized);
  return [...out].slice(0, 6);
}

/** Customer vocabulary from the synonym list plus spelling variants, capped so one query stays one bounded search. */
export function searchExpansions(query: string, entries: SearchSynonym[], locale = 'en'): string[] {
  return [...new Set([...expandSynonyms(query, entries, locale), ...queryVariants(query)])].slice(0, 10);
}
