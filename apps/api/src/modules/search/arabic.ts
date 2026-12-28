import { editDistance } from './spelling.js';
import { normalizeSearch } from './query-normalizer.js';

/** The catalogue is written in English, so an Arabic search matches nothing unless its words are translated first.
 *  `things` say what is wanted (a product type or a brand); `details` only narrow it down. Shopping vocabulary only:
 *  medicine names are not transliterated here, except everyday brand names printed on the pack.
 *  Outputs use the words that product and category names use. Staff can add more as synonyms in the admin search screen. */
const things: Record<string, string> = {
  'مرطب': 'moisturizer', 'مرطبات': 'moisturizer', 'ترطيب': 'moisturizer', 'لوشن': 'lotion', 'غسول': 'wash', 'غسول نسائي': 'intimate wash', 'منظف': 'cleanser',
  'مزيل عرق': 'deodorant', 'مزيل العرق': 'deodorant', 'مزيل رائحة العرق': 'deodorant', 'ديودرنت': 'deodorant', 'عرق': 'deodorant',
  'واقي شمس': 'sunscreen', 'واقي الشمس': 'sunscreen', 'واقي شمسي': 'sunscreen', 'صن بلوك': 'sunscreen', 'صن سكرين': 'sunscreen',
  'شامبو': 'shampoo', 'بلسم': 'conditioner', 'صابون': 'soap', 'سيروم': 'serum', 'تونر': 'toner', 'عطر': 'perfume', 'عطور': 'perfume',
  'مكياج': 'makeup', 'مزيل مكياج': 'makeup remover', 'مزيل المكياج': 'makeup remover', 'طلاء اظافر': 'nail polish', 'مناكير': 'nail polish',
  'معجون اسنان': 'toothpaste', 'معجون الاسنان': 'toothpaste', 'فرشاة اسنان': 'toothbrush', 'فرشاة الاسنان': 'toothbrush', 'فرشه اسنان': 'toothbrush',
  'غسول فم': 'mouthwash', 'غسول الفم': 'mouthwash', 'خيط اسنان': 'floss', 'مرطب شفاه': 'lip balm', 'مرطب الشفاه': 'lip balm', 'مرطب للشفاه': 'lip balm',
  'حفاضات': 'diaper', 'حفاظات': 'diaper', 'حفاض': 'diaper', 'بامبرز': 'pampers', 'مناديل': 'wipes', 'مناديل مبللة': 'wipes', 'رضاعة': 'feeding bottle', 'رضاعات': 'feeding bottle',
  'بشرة جافة': 'dry skin', 'البشرة الجافة': 'dry skin', 'للبشرة الجافة': 'dry skin', 'بشرة حساسة': 'sensitive skin', 'للبشرة الحساسة': 'sensitive skin',
  'فيتامين': 'vitamin', 'فيتامينات': 'vitamins', 'اوميغا': 'omega', 'اوميجا': 'omega', 'زيت السمك': 'fish oil', 'حديد': 'iron', 'زنك': 'zinc', 'مغنيسيوم': 'magnesium',
  'كالسيوم': 'calcium', 'كولاجين': 'collagen', 'بيوتين': 'biotin', 'بروتين': 'protein', 'كرياتين': 'creatine', 'ميلاتونين': 'melatonin', 'بروبيوتيك': 'probiotic',
  'بواسير': 'hemorrhoid', 'سعال': 'cough', 'كحة': 'cough', 'حرارة': 'fever', 'حمى': 'fever', 'زكام': 'cold', 'حساسية': 'allergy', 'امساك': 'constipation', 'اسهال': 'diarrhea', 'حموضة': 'heartburn',
  'حب الشباب': 'acne', 'حبوب الشباب': 'acne', 'قشرة': 'dandruff', 'القشرة': 'dandruff', 'تساقط الشعر': 'hair loss', 'تفتيح': 'whitening', 'تبييض': 'whitening', 'تصبغات': 'dark spot', 'هالات': 'eye cream', 'قمل': 'lice',
  'فرج': 'intimate', 'مهبل': 'vaginal', 'مهبلي': 'vaginal', 'منطقة حساسة': 'intimate', 'المنطقة الحساسة': 'intimate', 'فوط صحية': 'pads', 'مزلق': 'lubricant',
  'واقي ذكري': 'condom', 'الواقي الذكري': 'condom', 'كوندوم': 'condom', 'اختبار حمل': 'pregnancy test', 'اختبار الحمل': 'pregnancy test', 'فحص حمل': 'pregnancy test',
  'ميزان حرارة': 'thermometer', 'ميزان الحرارة': 'thermometer', 'جهاز ضغط': 'blood pressure monitor', 'جهاز الضغط': 'blood pressure monitor', 'جهاز سكر': 'glucose monitor', 'جهاز السكر': 'glucose monitor',
  'جهاز بخار': 'nebulizer', 'كمامات': 'mask', 'كمامة': 'mask', 'قفازات': 'gloves', 'شاش': 'gauze', 'لاصق': 'plaster', 'معقم': 'sanitizer', 'قطن': 'cotton', 'حليب اطفال': 'baby milk', 'حليب الاطفال': 'baby milk',
  'سيرافي': 'cerave', 'سيرا في': 'cerave', 'سيتافيل': 'cetaphil', 'لاروش بوزيه': 'la roche posay', 'لا روش بوزيه': 'la roche posay', 'لاروش': 'la roche posay', 'لا روش': 'la roche posay', 'بيوديرما': 'bioderma', 'فيشي': 'vichy',
  'يوسرين': 'eucerin', 'نيفيا': 'nivea', 'افين': 'avene', 'سيباميد': 'sebamed', 'اورال بي': 'oral b', 'سنسوداين': 'sensodyne', 'كولجيت': 'colgate', 'جونسون': 'johnsons', 'ديتول': 'dettol', 'سنتروم': 'centrum',
  'بنادول': 'panadol', 'بانادول': 'panadol', 'فيفادول': 'fevadol', 'ستربسلز': 'strepsils', 'فيكس': 'vicks', 'بيتادين': 'betadine', 'ديوركس': 'durex', 'اكيو تشيك': 'accu chek',
};
const details: Record<string, string> = {
  'كريم': 'cream', 'جل': 'gel', 'جيل': 'gel', 'رغوة': 'foam', 'بخاخ': 'spray', 'سبراي': 'spray', 'مرهم': 'ointment', 'زيت': 'oil', 'بودرة': 'powder', 'شراب': 'syrup', 'قطرة': 'drops', 'قطرات': 'drops',
  'اقراص': 'tablets', 'حبوب': 'tablets', 'كبسولات': 'capsules', 'ماسك': 'mask', 'رول': 'roll on',
  'وجه': 'face', 'جسم': 'body', 'شعر': 'hair', 'يد': 'hand', 'يدين': 'hand', 'قدم': 'foot', 'قدمين': 'foot', 'عين': 'eye', 'عيون': 'eye', 'عينين': 'eye', 'انف': 'nasal', 'اذن': 'ear', 'شفاه': 'lip', 'شفايف': 'lip', 'فم': 'mouth', 'اسنان': 'teeth', 'اظافر': 'nail', 'بشرة': 'skin', 'بشره': 'skin',
  'اطفال': 'kids', 'طفل': 'baby', 'رضع': 'baby', 'بيبي': 'baby', 'رجال': 'men', 'رجالي': 'men', 'نساء': 'women', 'نسائي': 'women', 'حوامل': 'pregnancy',
  'جافة': 'dry', 'جاف': 'dry', 'دهنية': 'oily', 'دهني': 'oily', 'حساسة': 'sensitive', 'شمس': 'sun', 'ليلي': 'night', 'سي': 'c', 'دي': 'd', 'بي': 'b', 'اي': 'e', 'ج': 'c', 'د': 'd', 'ب': 'b', 'ه': 'e', 'اكسترا': 'extra', 'ادفانس': 'advance', 'نايت': 'night',
};
/** Words that carry no product meaning on their own. */
const filler = new Set(['من', 'في', 'على', 'مع', 'عن', 'و', 'او', 'ال', 'ل', 'اريد', 'ابغي', 'افضل', 'احسن', 'رخيص', 'علاج', 'منتجات', 'منتج', 'ضد', 'رايحة', 'رائحة'].map(normalizeSearch));
const table = (entries: Record<string, string>) => new Map(Object.entries(entries).map(([arabic, english]) => [normalizeSearch(arabic), english]));
const thingWords = table(things), detailWords = table(details), arabicLetters = /[\u0621-\u064a]/;
/** "للوجه" (for the face), "والشفاه" (and the lips) and "البشرة" (the skin) carry small words joined to the front. */
const fronts = ['وال', 'لل', 'بال', 'ال', 'ول', 'و', 'ل', 'ب'];
const forms = (word: string) => [word, ...fronts.filter(front => word.startsWith(front) && word.length - front.length >= 2).map(front => word.slice(front.length))];

function lookup(word: string): { english: string; thing: boolean } | undefined {
  for (const form of forms(word)) {
    const thing = thingWords.get(form), detail = detailWords.get(form);
    if (thing ?? detail) return { english: (thing ?? detail)!, thing: thing !== undefined };
  }
  for (const form of forms(word)) if (form.length >= 5) {
    const near = [...thingWords.keys(), ...detailWords.keys()].filter(key => !key.includes(' ') && key.length >= 4 && editDistance(form, key) === 1);
    const english = new Set(near.map(key => thingWords.get(key) ?? detailWords.get(key)!));
    if (english.size === 1) return { english: [...english][0]!, thing: near.some(key => thingWords.has(key)) };
  }
  return undefined;
}

/** The query with its Arabic shopping words in English, wanted thing first, or null when it cannot be done honestly: an
 *  Arabic word that is not understood is only left out when the product type or brand itself was understood. */
export function translateArabic(query: string): { text: string; unknown: string[] } | null {
  const normalized = normalizeSearch(query);
  if (!arabicLetters.test(normalized)) return null;
  const tokens = normalized.split(' '), wanted: string[] = [], narrowing: string[] = [], unknown: string[] = [];
  let understood = false;
  for (let i = 0; i < tokens.length;) {
    const phrase = [3, 2].map(size => ({ size, words: tokens.slice(i, i + size) })).filter(item => item.words.length === item.size)
      .map(item => ({ size: item.size, english: forms(item.words[0]!).map(first => thingWords.get([first, ...item.words.slice(1)].join(' '))).find(Boolean) })).find(item => item.english);
    if (phrase) { wanted.push(phrase.english!); understood = true; i += phrase.size; continue; }
    const token = tokens[i++]!;
    if (!arabicLetters.test(token)) { narrowing.push(token); continue; }
    if (filler.has(token)) continue;
    const found = lookup(token);
    if (!found) unknown.push(token); else if (found.thing) { wanted.push(found.english); understood = true; } else narrowing.push(found.english);
  }
  if (!wanted.length && !narrowing.length || unknown.length && !understood) return null;
  return { text: [...new Set([...wanted, ...narrowing].flatMap(part => part.split(' ')))].join(' '), unknown };
}
