import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Db } from 'mongodb';
import { searchQuerySchema, searchResponseSchema, searchSuggestionsSchema } from '@almina/contracts/search';
import { buildVocabulary, catalogueVocabulary, emptyVocabulary } from '../apps/api/src/modules/search/vocabulary';
import { correctSpelling, medicineNames, medicinesNamed } from '../apps/api/src/modules/search/spelling';
import { translateArabic } from '../apps/api/src/modules/search/arabic';
import { queryIntent, relaxationQueries } from '../apps/api/src/modules/search/query-intent';
import { normalizeSearch, wordsInsideCode } from '../apps/api/src/modules/search/query-normalizer';
import { searchExpansions } from '../apps/api/src/modules/search/query-variants';
import { seedSynonyms } from '../apps/api/src/modules/search/synonyms';
import { SearchService } from '../apps/api/src/modules/search/search-service';
import { emptySuggestions } from '../apps/api/src/modules/search/atlas-provider';
import type { SearchProvider, Candidate, RetrievalInput } from '../apps/api/src/modules/search/search-types';
import { searchProducts, withCategory } from './fixtures/search/catalog';

/** Public product names, brands and types as listed on 2026-12-29, so a false correction shows up against the real shop. */
const catalogue = JSON.parse(readFileSync(new URL('./fixtures/search/catalogue-words.json', import.meta.url), 'utf8')) as { categories: string[]; products: [string, string, string][] };
const vocabulary = buildVocabulary(catalogue.products.map(([name, brand, productType]) => ({ name, brand, productType })), catalogue.categories);
const brands = [...new Set(catalogue.products.map(([, brand]) => brand).filter(Boolean))];
const candidate = (index: number, tier = 4, patch = {}): Candidate => ({ product: withCategory({ ...searchProducts[index]!, ...patch }), tier, lexicalRank: 1, matchedFields: ['fixture'] });

/** Answers only for the listed texts, and records every text it was asked for. */
function shop(answers: Record<string, Candidate[]>, extra: Partial<SearchProvider> = {}) {
  const asked: RetrievalInput[] = [];
  const provider: SearchProvider = { search: async request => { asked.push(request); return answers[request.text] ?? []; }, semanticSearch: async () => [], suggest: async () => emptySuggestions(), hydrate: async () => [], ...extra };
  const service = new SearchService(provider, async () => ({ synonyms: seedSynonyms, rules: [], brands }), undefined, async () => vocabulary);
  const search = async (q: string, more = {}) => { const { response } = await service.search(searchQuerySchema.parse({ q, ...more })); assert.ok(searchResponseSchema.safeParse(response).success); return response; };
  return { service, asked, search };
}

test('searches that found nothing in December 2026 now ask for the right product', async () => {
  for (const [typed, meant] of [
    ['laropochesey suncrren', 'la roche posay sunscreen'], ['laroche sunscreen', 'la roche sunscreen'], ['pailes cream', 'piles cream'],
    ['citrizin', 'cetirizine'], ['مزيل عرق', 'deodorant'], ['مرطب للوجه', 'moisturizer face'], ['فرج', 'intimate'], ['omega3', 'omega 3'],
  ] as const) {
    const { search } = shop({ [meant]: [candidate(0)] }), response = await search(typed);
    assert.equal(response.products.length, 1, typed);
    assert.equal(response.interpretedQuery, meant);
    assert.equal(response.correction, meant);
    assert.equal(response.query, typed, 'what was typed is kept');
    assert.equal(response.relaxed, false);
  }
  const cerave = await shop({ 'cerave facial': [candidate(0)] }).search('crave pm facial moisturising');
  assert.deepEqual([cerave.products.length, cerave.relaxed, cerave.interpretedQuery], [1, true, 'cerave facial']);
  const lips = await shop({ moisturizer: [candidate(0)] }).search('مرطب للوجه والشفاه');
  assert.deepEqual([lips.products.length, lips.relaxed], [1, true]);
  assert.ok(searchExpansions('hemoroid cream', seedSynonyms).includes('hemorrhoid cream'));
  assert.ok(searchExpansions('accucheck', seedSynonyms).includes('accu chek'));
  assert.ok(searchExpansions('piles cream', seedSynonyms).includes('hemorrhoid cream'));
});

test('common misspellings, joined names and split names reach the catalogue spelling', () => {
  for (const [typed, meant] of [
    ['larocheposay', 'la roche posay'], ['la rosh posay cream', 'la roche posay cream'], ['cera ve cleanser', 'cerave cleanser'], ['seravee', 'cerave'],
    ['biodrma', 'bioderma'], ['cetafil', 'cetaphil'], ['sebamid shampoo', 'sebamed shampoo'], ['pandol extra', 'panadol extra'], ['pampars', 'pampers'],
    ['magnisium', 'magnesium'], ['listrine', 'listerine'], ['sensodine', 'sensodyne'], ['whey protien', 'whey protein'], ['aerncia vitamin c', 'arencia vitamin c'],
    ['sunscren', 'sunscreen'], ['diapper', 'diaper'],
  ] as const) assert.equal(correctSpelling(typed, vocabulary).text, meant);
});

test('a medicine the shop does not list is never turned into something else', async () => {
  for (const name of ['alphagan', 'alphagan p', 'alfagan', 'sildenafil', 'sildenafl', 'sildinafil', 'fucidin cream', 'fusidin', 'dextromethorphan syrup', 'prednisone',
    'amoxicillin', 'amoxicilin', 'augmentin', 'azithromycin', 'xanax', 'tramadol', 'ozempic', 'mounjaro', 'warfarin', 'metformin', 'losartan', 'lyrica', 'cialis', 'viagra',
    'concerta', 'zineryt', 'roaccutane', 'lantus', 'januvia', 'crestor', 'eliquis', 'ventolin', 'symbicort', 'singulair', 'eltroxin', 'glucophage', 'cataflam', 'flagyl',
    'zovirax', 'daktacort', 'elocon', 'dermovate', 'betnovate']) {
    assert.equal(correctSpelling(name, vocabulary).changed, false, name);
    const { asked, search } = shop({ cream: [candidate(0)], syrup: [candidate(0)] });
    assert.equal((await search(name)).products.length, 0, name);
    assert.ok(asked.every(request => request.text !== 'cream' && request.text !== 'syrup'), name + ' must not become any cream or syrup');
  }
  assert.equal(translateArabic('حبوب سيلدينافيل'), null);
  const similar = buildVocabulary([{ name: 'Prednisolone tablets', productType: 'otc' }, { name: 'Zolmin tablets', productType: 'otc' }]);
  assert.equal(correctSpelling('prednisone', similar).changed, false);
  assert.equal(correctSpelling('zolpimin', similar).changed, false, 'two letters apart is too far for a medicine');
  // Neither name is on the protected list: the rule itself must hold. One different consonant is a different medicine.
  const rule = buildVocabulary([{ name: 'Tranolin tablets', brand: 'Tranolin', productType: 'otc' }]);
  assert.equal(correctSpelling('tramolin', rule).changed, false);
  assert.equal(correctSpelling('tranulin', rule).text, 'tranolin');
});

test('whole and half-typed medicine names are left alone, both while typing and when searched', () => {
  for (const name of medicineNames) {
    if (vocabulary.words.has(name)) continue;
    for (let end = 4; end <= name.length; end++) for (const typing of [true, false])
      assert.equal(correctSpelling(name.slice(0, end), vocabulary, { typing }).changed, false, `${name.slice(0, end)} (${name})`);
  }
});

test('an Arabic word that is not understood makes results related at best, and never offers pharmacy medicines for it', async () => {
  const medicine = candidate(0, 4, { productType: 'otc' }), general = candidate(1);
  const { search, service } = shop({ 'cough syrup': [medicine, general] }), response = await search('شراب كحة توبلكسيل');
  assert.deepEqual(response.products.map(p => p.product_id), [searchProducts[1]!.product_id]);
  assert.equal(response.relaxed, true); assert.equal(response.correction, null);
  assert.equal((await shop({ 'cough syrup': [medicine] }).search('شراب كحة توبلكسيل')).products.length, 0);
  assert.equal((await service.suggest(searchQuerySchema.parse({ q: 'شراب كحة توبلكسيل' }))).products.length, 0);
  assert.equal((await shop({ 'cough syrup': [medicine] }).search('شراب كحة')).products.length, 1, 'fully understood words still find pharmacy products');
  assert.deepEqual(translateArabic('بنادول اكسترا'), { text: 'panadol extra', unknown: [] });
  assert.deepEqual(translateArabic('فيتامين د'), { text: 'vitamin d', unknown: [] });
});

test('related searches on a corrected page come from the corrected words', async () => {
  const response = await shop({ 'piles cream': [candidate(0)] }).search('pailes cream');
  assert.ok(response.querySuggestions.some(item => item.name === 'hemorrhoid cream')); assert.ok(response.querySuggestions.every(item => !item.name.includes('pailes')));
});

test('known words, numbers, codes and unstocked goods are left as typed', () => {
  for (const q of ['colagen', 'kolgate', 'axis y dark spot', 'fever', 'folic', 'gas x', '92 snail', 'b12', 'pan', 'qv kids hair shampoo 200 ml'])
    assert.equal(correctSpelling(q, vocabulary).text, q);
  // Every name the shop sells must survive its own spelling check.
  for (const [name] of catalogue.products) { const text = normalizeSearch(name); assert.equal(correctSpelling(text, vocabulary).text, text); }
  assert.deepEqual(correctSpelling('anything', emptyVocabulary), { text: 'anything', changed: false, unknown: [] });
  assert.equal(wordsInsideCode('omega3'), 'omega 3');
  assert.equal(wordsInsideCode('PD1945'), undefined); assert.equal(wordsInsideCode('6291101234500'), undefined);
});

test('a medicine the shop does not list is never answered by typo matching', async () => {
  for (const q of ['betaserc', 'Ultram', 'betaserc 24mg tablets', 'cerave betaserc']) {
    const { asked, search } = shop({}); await search(q);
    assert.ok(asked.length && asked.every(request => request.exactWords === true), q);
  }
  for (const q of ['whey protien', 'laroche sunscreen', 'cerave cream', 'betasept']) {
    const { asked, search } = shop({}); await search(q);
    assert.ok(asked.length && asked.every(request => !request.exactWords), q);
  }
  const listed = [...medicineNames].filter(name => vocabulary.words.has(name)); assert.ok(listed.length > 20);
  for (const name of listed) { const { asked, search } = shop({ [name]: [candidate(0)] }); assert.equal((await search(name)).products.length, 1); assert.equal(asked[0]!.exactWords, false, name); }
});

test('suggestions for an unlisted medicine, whole or half typed, skip typo matching', async () => {
  const exact = async (q: string) => { const seen: (boolean | undefined)[] = []; const { service } = shop({}, { suggest: async (_input, _rules, exactWords) => { seen.push(exactWords); return emptySuggestions(); } });
    await service.suggest(searchQuerySchema.parse({ q })); return seen[0]; };
  assert.deepEqual(await Promise.all(['betaserc', 'alphag', 'alphagan p', 'cera', 'laroche', 'whey protien'].map(exact)), [true, true, true, true, false, false]);
  assert.deepEqual(medicinesNamed('alphag'), []); assert.deepEqual(medicinesNamed('alphag', true), ['alphagan']);
});

test('two equally likely words are left alone', () => {
  const tied = buildVocabulary([{ name: 'Balma', productType: 'general' }, { name: 'Balmo', productType: 'general' }]);
  assert.equal(correctSpelling('balme', tied).changed, false);
});

test('correction only runs when the typed words found nothing solid, and never for literal searches or product codes', async () => {
  const solid = shop({ 'laroche sunscreen': [candidate(0)], 'la roche sunscreen': [candidate(1)] });
  assert.equal((await solid.search('laroche sunscreen')).correction, null); assert.equal(solid.asked.length, 1);
  const literal = shop({ 'la roche sunscreen': [candidate(1)] });
  assert.equal((await literal.search('laroche sunscreen', { literal: 'true' })).products.length, 0); assert.equal(literal.asked.length, 1);
  const code = shop({}); await code.search('PD1945'); assert.equal(code.asked.length, 1);
  const loose = shop({ 'whey protien': [candidate(0, 6)], 'whey protein': [candidate(1)] });
  assert.deepEqual((await loose.search('whey protien')).products.map(p => p.product_id), [searchProducts[1]!.product_id, searchProducts[0]!.product_id]);
});

test('a corrected search keeps pharmacy products, the filters and the price the shopper asked for', async () => {
  const { asked, search } = shop({ 'piles cream': [candidate(0, 5, { productType: 'otc' })] });
  assert.equal((await search('pailes cream under 90', { inStock: 'true' })).products.length, 1);
  assert.equal(asked[1]!.intent.maxPrice, 90); assert.equal(asked[1]!.input.inStock, true);
});

test('spelling help failing or running late never loses results already found', async () => {
  let calls = 0;
  const provider = shop({}, { search: async () => { if (calls++) throw Error('Search budget exceeded'); return [candidate(0, 6)]; } });
  const response = await provider.search('whey protien'); assert.equal(response.products.length, 1); assert.equal(response.unavailable, false);
  const noWords = new SearchService({ search: async () => [], semanticSearch: async () => [], suggest: async () => emptySuggestions(), hydrate: async () => [] },
    async () => ({ synonyms: [], rules: [], brands: [] }), undefined, async () => { throw Error('offline'); });
  assert.equal((await noWords.search(searchQuerySchema.parse({ q: 'laroche' }))).response.unavailable, false);
});

test('an unknown word is dropped only when a brand or product type remains', () => {
  const plan = (q: string, unknown: string[]) => { const { intent, text } = queryIntent({ q }, brands); return relaxationQueries(text, intent, unknown); };
  assert.equal(plan('cerave pm facial', ['pm'])[0], 'cerave facial');
  assert.deepEqual(plan('fucidin cream', ['fucidin']), []);
  assert.ok(plan('cerave pm', ['pm']).includes('cerave'));
});

test('suggestions while typing: joined names, Arabic, and unfinished words are not rewritten', async () => {
  const suggest = (q: string) => { const seen: string[] = []; const { service, asked } = shop({ 'la roche sunscreen': [candidate(0)] }, { suggest: async input => { seen.push(input.q); return ['la roche', 'deodorant'].includes(input.q) ? { ...emptySuggestions(), products: [{ name: 'Found', href: '/products/x' }] } : emptySuggestions(); } });
    return service.suggest(searchQuerySchema.parse({ q })).then(result => { assert.ok(searchSuggestionsSchema.safeParse(result).success); return { result, seen, asked }; }); };
  const joined = await suggest('laroche'); assert.equal(joined.result.products.length, 1); assert.equal(joined.result.related[0]!.name, 'la roche');
  assert.equal((await suggest('مزيل عرق')).result.products.length, 1);
  assert.equal((await suggest('laroche sunscreen')).result.products.length, 1);
  assert.deepEqual((await suggest('moistur')).seen, ['moistur'], 'an unfinished known word is searched once, as typed');
});

test('the catalogue vocabulary is read once, reused, and a failed read is only missing help', async () => {
  let reads = 0;
  const db = (fail: boolean) => ({ collection: () => ({ find: () => { reads++; const cursor = { limit: () => cursor, toArray: async () => { if (fail) throw Error('offline'); return [{ name: 'CeraVe Cream', brand: 'CeraVe', productType: 'general' }]; } }; return cursor; } }) }) as unknown as Db;
  const working = db(false); const [a, b] = await Promise.all([catalogueVocabulary(working), catalogueVocabulary(working)]); await catalogueVocabulary(working);
  assert.ok(a.words.has('cerave')); assert.equal(a, b); assert.equal(reads, 3, 'three collections, once');
  assert.equal((await catalogueVocabulary(db(true))).words.size, 0);
});
