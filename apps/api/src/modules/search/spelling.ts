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
export const medicineNames: ReadonlySet<string> = new Set(`abilify accolate accupril actiq actonel actos acyclovir aczone adalat adderall advantan aerinaze aerius afrezza albendazole
aldactone aldara allegra alphagan alprazolam altace amaryl ambien amitriptyline amlodipine amoxicillin amoxil ampicillin anoro
antabuse aprovel arava arcoxia aricept arimidex aripiprazole asmanex atacand atarax atelvia atenolol ativan atorvastatin
atrovent aubagio augmentin avamys avandia avelox avodart avonex azilect azithromycin azopt baclofen bactrim banzel basaglar
belsomra benazepril benicar bepreve besivance betagan betahistine betamethasone betapace betaserc biaxin biktarvy bilaxten
bisoprolol blopress boniva bonjela breo brilinta brimonidine briviact budesonide bupropion buscopan buspar byetta bystolic
caduet cafergot caltrate candesartan canesten capoten captopril carafate carbamazepine cardace cardura carvedilol ceclor
cefalexin cefixime cefspan cefuroxime celebrex celecoxib celexa cephalexin cerazette champix chloramphenicol cialis cilest
ciloxan cinnarizine cipralex cipro ciprobay ciprofloxacin circadin citalopram citracal clarinase clarithromycin claritine
cleocin clexane clindamycin clinoril clobetasol clomid clonazepam clonidine clopidogrel clotrimazole codeine colchicine
colofac combigan combivent concerta concor controloc copaxone cordarone corlanor cormax cosopt coversyl cozaar creon crestomed
cutivate cyklokapron cymbalta cystone daflon dalacin daliresp dapoxetine daypro decadron decapeptyl deltacortril depakine depo
descovy desloratadine dexamethasone dexilant dextromethorphan diamicron diane diazepam diclofenac differin diflucan digoxin
dilantin diltiazem dioralyte diovan diprosone domperidone doxium doxycycline duac dulcolax dulera duloxetine duphaston
duragesic durezol duricef duspatalin ebastel ebixa edarbi efexor effient efudix elavil elica elidel eliphos enalapril enbrel
entresto epiduo epivir erythromycin escitalopram esomeprazole estrace estradiol eumovate euthyrox evista exelon exforge
exoderil ezetrol factive faktu famotidine famvir farxiga feburic feldene femara femodene feroglobin ferose finacea finasteride
flixotide fluconazole flunarizine fluoxetine fluticasone foradil forteo forxiga fosamax fraxiparine fucicort fucidin
fucithalmic furosemide fycompa gabapentin gabitril galvus ganfort gaviscon gentamicin geodon gilenya gingko glibenclamide
gliclazide glimepiride glucobay glyxambi gonal gynera halcion haldol haloperidol harvoni hirudoid humalog humira hydralazine
hydrochlorothiazide hydrocortisone hydroxyzine hyzaar ibuprofen imigran imodium imovane imuran indapamide inderal indomethacin
insulin invanz invokana isoptin isotretinoin ivermectin jardiance jentadueto kamagra kapidex keflex keppra ketek ketoconazole
ketoprofen klacid lamictal lamisil lamotrigine lamprene lanoxin lansoprazole lantus lasix lasonil latuda lescol letrozole
levaquin levemir levitra levocetirizine levofloxacin levonorgestrel levothyroxine lexapro lexotanil librax linzess lioresal
lipanthyl lipitor lisinopril lithium livalo loceryl locoid lodine logynon lomotil loperamide lopid lopresor loratadine
lorazepam losartan losec lotemax lotensin lovenox lumigan lunesta luvox luxiq lyrica maalox macrobid madopar maltofer marvelon
maxalt maxidex mebendazole mebeverine meclizine medrol mefenamic meloxicam meronem metformin methotrexate methylphenidate
metoclopramide metoprolol metrogel metronidazole miacalcin micardis miconazole microgynon minocin minoxidil mirapex mirena
misoprostol mobic momate mometasone montelukast monurol motegrity motilium mounjaro movicol multaq mupirocin muscadol mycota
myolgin naltrexone namenda naproxen nasonex natrilix nebilet neomercazole nerisone nesina neupro neurontin nevanac nexium
niaspan nifedipine nitrofurantoin nizoral nootropil norethisterone norflex noroxin norpace norvasc novorapid nucynta nuril
nuvaring nystatin olanzapine olmetec olux omeprazole omnic omnicef onbrez ondansetron onfi onglyza optive orlistat ospen
osteocare ozempic pamelor pantoloc pantoprazole paracetamol pariet paroxetine pataday patanol pentasa percocet permethrin
pevaryl phenergan phenytoin phoslo piracetam plaquenil plavix plendil ponstan pradaxa praluent prandin precose prednisolone
prednisone pregabalin premarin primolut primperan pristiq procoralan proctosedyl progesterone prolia promethazine propecia
propranolol proscar protopic provera prozac pulmicort quadriderm questran quetiapine rabeprazole ramipril ranexa ranitidine
razadyne refresh relafen relaxon relenza relpax remeron remicade renitec renvela reparil repatha requip restasis restoril
rexulti rhinocort risperdal risperidone ritalin rivotril roaccutane rocephin rohypnol rosuvastatin rowatinex rozerem rupafin
rybelsus rythmol salbutamol salofalk saphris savaysa saxenda semaglutide sensipar septrin serc seretide serevent seroquel
seroxat sertraline sevikar sibelium sildenafil simbrinza simvastatin sinemet singulex sirdalud sitagliptin skinlite skinoren
sonata sovaldi spasmex spiriva spironolactone sporanox starlix steglatro stilnox strattera stromectol stugeron suboxone
subutex sumatriptan sumycin suprax symlin synalar synjardy systane tadalafil tadalista tambocor tamiflu tamoxifen tamsulosin
tanakan tanatril tavanic tazocin tazorac tecfidera tegretol tekturna telfast telmisartan temesta temovate tenoretic tenormin
terbinafine teveten theophylline tildiem timoptic tirzepatide tobradex topamax topiramate toradol toujeo trajenta tramadol
tranexamic travatan travocort travogen trelegy tresiba tretinoin triamcinolone tricilest tricor trileptal trintellix tritace
trulicity truvada twynsta tygacil ultibro ultram unasyn urocit ursofalk vagifem valium valproate valsartan valtrex vardenafil
vasotec vastarel velosef venlafaxine venofer venoruton ventide verapamil vermicure vermox viagra vibramycin vicodin victoza
vigamox viibryd vimpat vistaril voltfast vraylar vytorin warfarin wegovy welchol wellbutrin xalatan xanax xarelto xatral
xifaxan xigduo xofluza xyzal yasmin yaz zafirlukast zanidip zantac zarontin zegerid zentel zestril zetia ziana zinacef zinnat
zithromax zocor zofran zoladex zoloft zolpidem zomig zylet zyloprim zyloric zyprexa zyvox`.split(/\s+/));

/** Well-known pharmacy items and brands. When the shop does not stock one, a near spelling of it must not become something
 *  else that is stocked ("colagen" is collagen, not cologne). Has no effect on the ones that are in the catalogue. */
const shopNames = new Set(`aptamil argan ashwagandha aveeno avene bebelac biotin cannula castor ceramide cerelac cinnamon cologne colgate collagen
creatine electrolyte eucerin garnier gillette ginseng glucosamine glutathione glycerin huggies hyaluronic kendamil keratin lactulose lanolin
magnesium melatonin neutrogena niacinamide nivea nutella pediasure probiotic psyllium retinol rosemary salicylic similac spirulina turmeric vaseline
vitamin zinc`.split(/\s+/));
const realNames = [...medicineNames, ...shopNames];

const letters = /^[a-z]+$/;
/** The consonants by sound, doubles merged. People misspell vowels, so "citrizin" and "cetirizine" share one form. */
const consonants = (word: string) => word.replace(/ph/g, 'f').replace(/c(?=[eiy])/g, 's').replace(/[aeiouyh]/g, '').replace(/[ckq]/g, 'k').replace(/z/g, 's').replace(/(.)\1+/g, '$1');
const sortedLetters = (word: string) => [...word].sort().join('');
const lastSound = (word: string) => word.replace(/e+$/, '').at(-1);
function pairSimilarity(a: string, b: string) {
  const pairs = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) { const pair = a.slice(i, i + 2); pairs.set(pair, (pairs.get(pair) ?? 0) + 1); }
  let shared = 0;
  for (let i = 0; i < b.length - 1; i++) { const pair = b.slice(i, i + 2), left = pairs.get(pair) ?? 0; if (left) { shared++; pairs.set(pair, left - 1); } }
  return 2 * shared / (a.length + b.length - 2);
}

/** A brand of two or more words that the shopper ran together or badly misspelled ("laropochesey" for La Roche-Posay). Only long
 *  names that start the same way, and only when no other brand is about as close. One-word brands go through closestWord. */
function closestBrand(typed: string, brands: Vocabulary['brands']): string | undefined {
  const exact = brands.get(typed);
  if (exact) return exact;
  if (typed.length < 10) return undefined;
  const near = [...brands].filter(([joined, written]) => written.includes(' ') && joined.length >= 10 && joined.slice(0, 3) === typed.slice(0, 3) && Math.abs(joined.length - typed.length) <= 2)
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
    if (word.length < 4 || !startsAlike(typed[0]!, word[0]!) || word[0] !== typed[0] && (vocabulary.medicineWords.has(word) || typed.length < 5 || Math.abs(word.length - typed.length) > 1) || Math.abs(word.length - typed.length) > 2) continue;
    const edits = editDistance(typed, word), sounds = consonants(word) === sound;
    // More than one edit is only believable when the word also ends the same way (controloc is not control).
    const sameEnd = lastSound(typed) === lastSound(word);
    const sameSound = typed.length >= 6 && sound.length >= 4 && edits <= 3 && sounds && sameEnd;
    // One different consonant is a different medicine (betaserc, betasept), so a medicine needs the same consonants, the same
    // letters in another order, or only a plural "s" between them.
    if (vocabulary.medicineWords.has(word) && !(sounds && edits <= 1 && typed.length >= 6) && !sameSound && sortedLetters(word) !== sortedLetters(typed) && !sameWord(word, typed)) continue;
    const allowed = sameEnd && (typed.length >= 8 || typed.length === 7 && sounds) ? 2 : 1;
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

/** Known medicine names in the text. `typing` also counts an unfinished last word ("alphag"). */
export function medicinesNamed(text: string, typing = false): string[] {
  const tokens = text.split(' ').filter(Boolean), last = tokens.at(-1) ?? '';
  return [...tokens.filter(token => medicineNames.has(token)), ...(typing && last.length >= 4 ? [...medicineNames].filter(name => name !== last && name.startsWith(last)) : [])];
}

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
    // "alphag" is an unfinished Alphagan, not a misspelled something else.
    const unfinishedName = last && token.length >= 4 && realNames.some(name => name.startsWith(token) && !vocabulary.words.has(name));
    if (understood(token) || unfinishedName) { out.push(token); continue; }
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
