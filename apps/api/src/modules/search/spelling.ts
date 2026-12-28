import { emptyVocabulary, type Vocabulary } from './vocabulary.js';

/** Edits (add, drop, change or swap a letter) between two words. Returns 3 as soon as the lengths differ by more than two. */
export function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const rows = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) rows[i]![0] = i;
  for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    rows[i]![j] = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i]![j] = Math.min(rows[i]![j]!, rows[i - 2]![j - 2]! + 1);
  }
  return rows[a.length]![b.length]!;
}

/** Real medicine names. Typed correctly they mean that medicine and nothing else, so when the shop does not list one, the
 *  honest answer is "no results". Turning it into a similar-looking name that is in stock could put the wrong medicine in a cart. */
const medicineNames = new Set(`acyclovir adalat adderall albendazole alprazolam alphagan amitriptyline amlodipine amoxicillin amoxil ampicillin aripiprazole
atenolol atorvastatin augmentin azithromycin baclofen betamethasone bisoprolol brimonidine budesonide bupropion candesartan captopril carbamazepine
carvedilol cefalexin cefixime cefuroxime celebrex celecoxib cephalexin chloramphenicol cialis ciprofloxacin citalopram clarithromycin clindamycin
clobetasol clomid clonazepam clonidine clopidogrel clotrimazole codeine colchicine concor concerta dapoxetine desloratadine dexamethasone
dextromethorphan diazepam diclofenac digoxin diltiazem domperidone doxycycline duloxetine enalapril erythromycin escitalopram esomeprazole
estradiol famotidine finasteride fluconazole fluoxetine fluticasone fucicort fucidin fucithalmic furosemide gabapentin gentamicin glibenclamide
gliclazide glimepiride haloperidol hydralazine hydrochlorothiazide hydrocortisone hydroxyzine ibuprofen indapamide indomethacin insulin
isotretinoin ivermectin ketoconazole ketoprofen lamotrigine lansoprazole letrozole levocetirizine levofloxacin levonorgestrel levothyroxine
lexapro lipitor lisinopril lithium loperamide loratadine lorazepam losartan lyrica mebendazole mefenamic meloxicam metformin methotrexate
methylphenidate metoclopramide metoprolol metronidazole miconazole minoxidil misoprostol mometasone montelukast mounjaro mupirocin naproxen
nexium nifedipine nitrofurantoin norethisterone nystatin olanzapine omeprazole ondansetron orlistat ozempic pantoprazole paracetamol paroxetine
permethrin phenytoin plavix prednisolone prednisone pregabalin progesterone promethazine propranolol quetiapine rabeprazole ramipril ranitidine
risperidone rosuvastatin roaccutane salbutamol saxenda semaglutide sertraline sildenafil simvastatin sitagliptin spironolactone sumatriptan
tadalafil tamoxifen tamsulosin telmisartan terbinafine tirzepatide topiramate tramadol tranexamic tretinoin triamcinolone valproate valsartan
vardenafil venlafaxine verapamil viagra warfarin wegovy xanax xarelto zithromax zolpidem zoloft`.split(/\s+/));

/** Well-known pharmacy items and brands. When the shop does not stock one, a near spelling of it must not become something
 *  else that is stocked ("colagen" is collagen, not cologne). Has no effect on the ones that are in the catalogue. */
const shopNames = new Set(`aptamil argan ashwagandha aveeno avene bebelac biotin cannula castor ceramide cerelac cinnamon cologne colgate collagen
creatine electrolyte eucerin garnier gillette ginseng glucosamine glutathione glycerin huggies hyaluronic kendamil keratin lactulose lanolin
magnesium melatonin neutrogena niacinamide nivea nutella pediasure probiotic psyllium retinol rosemary salicylic similac spirulina turmeric vaseline
vitamin zinc`.split(/\s+/));
const realNames = [...medicineNames, ...shopNames];

const letters = /^[a-z]+$/;
/** The consonants, doubles merged. People misspell vowels, so "citrizin" and "cetirizine" share "ctrzn". */
const consonants = (word: string) => word.replace(/ph/g, 'f').replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
function pairSimilarity(a: string, b: string) {
  const pairs = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) { const pair = a.slice(i, i + 2); pairs.set(pair, (pairs.get(pair) ?? 0) + 1); }
  let shared = 0;
  for (let i = 0; i < b.length - 1; i++) { const pair = b.slice(i, i + 2), left = pairs.get(pair) ?? 0; if (left) { shared++; pairs.set(pair, left - 1); } }
  return 2 * shared / (a.length + b.length - 2);
}

/** A whole brand name the shopper ran together or badly misspelled ("laropochesey" for La Roche-Posay). Only long brand names
 *  that start the same way, and only when no other brand is about as close. */
function closestBrand(typed: string, brands: Vocabulary['brands']): string | undefined {
  const exact = brands.get(typed);
  if (exact) return exact;
  if (typed.length < 8) return undefined;
  const near = [...brands].filter(([joined]) => joined.length >= 8 && joined.slice(0, 3) === typed.slice(0, 3) && Math.abs(joined.length - typed.length) <= 2)
    .map(([joined, written]) => ({ written, score: pairSimilarity(typed, joined) })).filter(item => item.score >= 0.6).sort((a, b) => b.score - a.score);
  return near[0] && (!near[1] || near[0].score - near[1].score >= 0.1) ? near[0].written : undefined;
}

/** Letters people swap at the start of a brand because they sound alike ("Serave", "Kolgate"). */
const startsAlike = (a: string, b: string) => a === b || ['cks', 'sz', 'fp', 'gj'].some(group => group.includes(a) && group.includes(b));

function closestWord(typed: string, vocabulary: Vocabulary): string | undefined {
  if (typed.length < 4) return undefined;
  const sound = consonants(typed);
  const near: { word: string; rank: number; uses: number }[] = [];
  for (const [word, uses] of vocabulary.words) {
    if (word.length < 4 || !startsAlike(typed[0]!, word[0]!) || word[0] !== typed[0] && (vocabulary.medicineWords.has(word) || typed.length < 5) || Math.abs(word.length - typed.length) > 2) continue;
    const edits = editDistance(typed, word);
    const sameSound = typed.length >= 6 && sound.length >= 4 && edits <= 3 && consonants(word) === sound;
    // Two medicines can differ by two letters (prednisone, prednisolone), so a medicine needs one edit or the same sound.
    const allowed = vocabulary.medicineWords.has(word) || typed.length < 7 ? 1 : 2;
    if (edits <= allowed || sameSound) near.push({ word, uses, rank: sameSound ? Math.min(edits, 1.5) : edits });
  }
  near.sort((a, b) => a.rank - b.rank || b.uses - a.uses);
  const [best, next] = near;
  // Closer to a real item the shop does not list than to anything it does: say nothing rather than guess another product.
  if (best && realNames.some(name => startsAlike(name[0]!, typed[0]!) && !vocabulary.words.has(name) && editDistance(typed, name) <= Math.min(2, best.rank))) return undefined;
  // Two equally close words are only settled by one being far more common in the shop. Otherwise leave what was typed.
  if (!best || next && next.rank === best.rank && best.uses < next.uses * 3 && !sameWord(best.word, next.word)) return undefined;
  return best.word;
}
/** "cream" and "creams": picking either finds the same products. */
const sameWord = (a: string, b: string) => a === b + 's' || b === a + 's' || a === b + 'es' || b === a + 'es';

export type SpellingResult = { text: string; changed: boolean; /** Words the shop does not use and that could not be corrected. */ unknown: string[] };

/** Rewrites only the words the shop does not know. `typing` is for suggestions, where the last word may be unfinished.
 *  `also` lists words that are understood without being in the catalogue, such as synonym vocabulary. */
export function correctSpelling(text: string, vocabulary: Vocabulary = emptyVocabulary, options: { typing?: boolean; also?: ReadonlySet<string> } = {}): SpellingResult {
  const tokens = text.split(' ').filter(Boolean), out: string[] = [], unknown: string[] = [];
  if (!vocabulary.words.size || tokens.length > 10) return { text, changed: false, unknown };
  const understood = (token: string) => !letters.test(token) || token.length < 2 || vocabulary.words.has(token) || medicineNames.has(token) || shopNames.has(token) || Boolean(options.also?.has(token));
  for (let i = 0; i < tokens.length;) {
    // A name typed in pieces ("cera ve", "la rosh posay"): at least one piece is unknown, and no understood word that is not
    // part of that name may be swallowed.
    let taken = 0;
    for (const size of [4, 3, 2]) {
      const part = tokens.slice(i, i + size);
      if (part.length < size || !part.every(token => letters.test(token)) || part.every(understood)) continue;
      const together = part.join(''), written = vocabulary.words.has(together) ? together : closestBrand(together, vocabulary.brands);
      if (!written || !part.every(token => !understood(token) || token.length < 3 || written.split(' ').includes(token))) continue;
      out.push(written); taken = size; break;
    }
    if (taken) { i += taken; continue; }
    const token = tokens[i]!, last = i === tokens.length - 1;
    i++;
    if (understood(token)) { out.push(token); continue; }
    const starts = token.length >= (options.typing ? 2 : 5) && last
      ? [...vocabulary.words].filter(([word]) => word.startsWith(token)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] : undefined;
    // While typing, an unfinished word is left alone; in a finished search it is completed.
    if (starts && options.typing) { out.push(token); continue; }
    const brandStart = last && token.length >= 6 ? [...vocabulary.brands].find(([joined]) => joined.startsWith(token))?.[1] : undefined;
    const found = vocabulary.joined.get(token) ?? closestBrand(token, vocabulary.brands) ?? brandStart ?? closestWord(token, vocabulary) ?? starts;
    if (found) out.push(found); else { out.push(token); unknown.push(token); }
  }
  const corrected = out.join(' ');
  return { text: corrected, changed: corrected !== text, unknown };
}
