import type { Db, Document } from 'mongodb';
import { normalizeSearch } from './query-normalizer.js';
import { publicSearchFilter } from './policy.js';

/** The words the shop itself uses, built from what is on sale now, so a new brand is understood without anyone adding it. */
export type Vocabulary = {
  /** Every catalogue word and how many products or categories use it. */
  words: ReadonlyMap<string, number>;
  /** Words that only ever appear on medicines. These are matched far more strictly than ordinary words. */
  medicineWords: ReadonlySet<string>;
  /** Neighbouring words run together, mapped to how they are written: "laroche" to "la roche". */
  joined: ReadonlyMap<string, string>;
  /** Whole brand names run together, mapped to how they are written: "larocheposay" to "la roche posay". */
  brands: ReadonlyMap<string, string>;
};
export const emptyVocabulary: Vocabulary = { words: new Map(), medicineWords: new Set(), joined: new Map(), brands: new Map() };
export type VocabularyProduct = { name?: unknown; brand?: unknown; familyBrand?: unknown; productForm?: unknown; productType?: unknown };

const latin = /^[a-z]{2,}$/;
const wordsOf = (value: unknown) => typeof value === 'string' ? normalizeSearch(value).split(' ').filter(Boolean) : [];

export function buildVocabulary(products: Iterable<VocabularyProduct>, categoryNames: Iterable<string> = []): Vocabulary {
  const words = new Map<string, number>(), ordinary = new Set<string>(), joined = new Map<string, string>(), brands = new Map<string, string>();
  const count = (tokens: string[]) => { for (const token of new Set(tokens)) if (latin.test(token)) words.set(token, (words.get(token) ?? 0) + 1); };
  const pair = (tokens: string[]) => {
    for (let i = 0; i < tokens.length - 1; i++) {
      const [first, second] = [tokens[i]!, tokens[i + 1]!];
      if (latin.test(first) && latin.test(second) && first.length + second.length >= 6 && !joined.has(first + second)) joined.set(first + second, `${first} ${second}`);
    }
  };
  for (const product of products) {
    const brand = wordsOf(product.brand ?? product.familyBrand), name = wordsOf(product.name);
    const tokens = [...name, ...brand, ...wordsOf(product.productForm)];
    count(tokens);
    if (product.productType === 'general') for (const token of tokens) ordinary.add(token);
    pair(name);
    pair(brand);
    if (brand.length && brand.length <= 4 && brand.every(token => latin.test(token))) brands.set(brand.join(''), brand.join(' '));
  }
  for (const name of categoryNames) { const tokens = wordsOf(name); count(tokens); for (const token of tokens) ordinary.add(token); }
  return { words, medicineWords: new Set([...words.keys()].filter(word => !ordinary.has(word))), joined, brands };
}

const refreshMs = 15 * 60000, retryMs = 60000;
type Entry = { value: Vocabulary; refreshAt: number; pending?: Promise<Vocabulary> | undefined };
const cached = new WeakMap<Db, Entry>();

async function load(db: Db): Promise<Vocabulary> {
  const shown = { disabled: { $ne: true }, archivedAt: { $exists: false }, name: { $type: 'string' } };
  const [products, sections, subsections] = await Promise.all([
    db.collection('products').find<VocabularyProduct & Document>(publicSearchFilter, { maxTimeMS: 1500, projection: { _id: 0, name: 1, brand: 1, familyBrand: 1, productForm: 1, productType: 1 } }).limit(20000).toArray(),
    db.collection('categories').find(shown, { maxTimeMS: 1000, projection: { _id: 0, name: 1 } }).limit(1000).toArray(),
    db.collection('subcategories').find(shown, { maxTimeMS: 1000, projection: { _id: 0, name: 1 } }).limit(2000).toArray(),
  ]);
  return buildVocabulary(products, [...sections, ...subsections].map(row => String(row.name)));
}

/** Read at most every 15 minutes. A refresh never holds up a search once a copy exists, and a failed read only means
 *  spelling help is missing or a little old. It never fails the search. */
export async function catalogueVocabulary(db: Db): Promise<Vocabulary> {
  const entry: Entry = cached.get(db) ?? { value: emptyVocabulary, refreshAt: 0 };
  cached.set(db, entry);
  if (!entry.pending && entry.refreshAt <= Date.now()) {
    entry.pending = load(db).then(value => { entry.value = value; entry.refreshAt = Date.now() + refreshMs; return value; },
      () => { entry.refreshAt = Date.now() + retryMs; return entry.value; }).finally(() => { entry.pending = undefined; });
  }
  return entry.value.words.size || !entry.pending ? entry.value : entry.pending;
}
