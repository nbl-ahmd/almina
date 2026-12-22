/** Phone numbers, stored in one unambiguous international form (E.164: "+", country code, national number).
 *
 *  A number without "+" or "00" is read only when it has a United Arab Emirates shape (05…, 5…, 0 + landline, 971…),
 *  because most customers are here. Any other bare number is rejected rather than given a guessed country.
 *  Deliberately dependency-free: these rules reach the checkout bundle. */

/** `lengths` is the shortest and longest national number, without the trunk "0". */
export type PhoneCountry = { iso: string; dial: string; name: string; ar: string; lengths: readonly [number, number] };
const country = (iso: string, dial: string, name: string, ar: string, min: number, max = min): PhoneCountry => ({ iso, dial, name, ar, lengths: [min, max] });

export const phoneCountries: readonly PhoneCountry[] = [
  country('AE', '971', 'United Arab Emirates', 'الإمارات', 8, 9),
  country('SA', '966', 'Saudi Arabia', 'السعودية', 9),
  country('OM', '968', 'Oman', 'عُمان', 8),
  country('QA', '974', 'Qatar', 'قطر', 8),
  country('KW', '965', 'Kuwait', 'الكويت', 8),
  country('BH', '973', 'Bahrain', 'البحرين', 8),
  country('IN', '91', 'India', 'الهند', 10),
  country('PK', '92', 'Pakistan', 'باكستان', 9, 10),
  country('BD', '880', 'Bangladesh', 'بنغلاديش', 8, 10),
  country('LK', '94', 'Sri Lanka', 'سريلانكا', 9),
  country('NP', '977', 'Nepal', 'نيبال', 8, 10),
  country('PH', '63', 'Philippines', 'الفلبين', 8, 10),
  country('EG', '20', 'Egypt', 'مصر', 8, 10),
  country('JO', '962', 'Jordan', 'الأردن', 8, 9),
  country('LB', '961', 'Lebanon', 'لبنان', 7, 8),
  country('SY', '963', 'Syria', 'سوريا', 8, 9),
  country('IQ', '964', 'Iraq', 'العراق', 8, 10),
  country('YE', '967', 'Yemen', 'اليمن', 7, 9),
  country('PS', '970', 'Palestine', 'فلسطين', 8, 9),
  country('SD', '249', 'Sudan', 'السودان', 9),
  country('IR', '98', 'Iran', 'إيران', 10),
  country('AF', '93', 'Afghanistan', 'أفغانستان', 9),
  country('MA', '212', 'Morocco', 'المغرب', 9),
  country('DZ', '213', 'Algeria', 'الجزائر', 8, 9),
  country('TN', '216', 'Tunisia', 'تونس', 8),
  country('ET', '251', 'Ethiopia', 'إثيوبيا', 9),
  country('KE', '254', 'Kenya', 'كينيا', 9, 10),
  country('UG', '256', 'Uganda', 'أوغندا', 9),
  country('NG', '234', 'Nigeria', 'نيجيريا', 8, 10),
  country('ZA', '27', 'South Africa', 'جنوب أفريقيا', 9),
  country('TR', '90', 'Türkiye', 'تركيا', 10),
  country('GB', '44', 'United Kingdom', 'المملكة المتحدة', 9, 10),
  country('IE', '353', 'Ireland', 'أيرلندا', 7, 9),
  country('FR', '33', 'France', 'فرنسا', 9),
  country('DE', '49', 'Germany', 'ألمانيا', 6, 11),
  country('IT', '39', 'Italy', 'إيطاليا', 6, 11),
  country('ES', '34', 'Spain', 'إسبانيا', 9),
  country('NL', '31', 'Netherlands', 'هولندا', 9),
  country('CH', '41', 'Switzerland', 'سويسرا', 9),
  country('SE', '46', 'Sweden', 'السويد', 7, 10),
  country('RU', '7', 'Russia / Kazakhstan', 'روسيا / كازاخستان', 10),
  country('UA', '380', 'Ukraine', 'أوكرانيا', 9),
  country('US', '1', 'USA / Canada', 'أمريكا / كندا', 10),
  country('AU', '61', 'Australia', 'أستراليا', 9),
  country('NZ', '64', 'New Zealand', 'نيوزيلندا', 8, 10),
  country('CN', '86', 'China', 'الصين', 10, 11),
  country('HK', '852', 'Hong Kong', 'هونغ كونغ', 8),
  country('SG', '65', 'Singapore', 'سنغافورة', 8),
  country('MY', '60', 'Malaysia', 'ماليزيا', 8, 10),
  country('ID', '62', 'Indonesia', 'إندونيسيا', 8, 12),
  country('TH', '66', 'Thailand', 'تايلاند', 8, 9),
  country('JP', '81', 'Japan', 'اليابان', 9, 10),
  country('KR', '82', 'South Korea', 'كوريا الجنوبية', 8, 11),
  country('BR', '55', 'Brazil', 'البرازيل', 10, 11),
];
export const defaultPhoneCountry = 'AE';
export function phoneCountry(iso: string): PhoneCountry | undefined { return phoneCountries.find(item => item.iso === iso); }

/** UAE: a mobile (5x xxx xxxx) or a landline (area code 2, 3, 4, 6, 7 or 9 and seven digits). */
const uaeNational = /^(5\d{8}|[234679]\d{7})$/;

/** Arabic-Indic and Persian digits become 0-9; spacing, punctuation and the invisible direction marks that come with a
 *  number copied from a chat are dropped. */
export function cleanPhone(raw: string): string {
  return raw.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 0xf))
    .replace(/[\s().\-\u2010-\u2015\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '');
}

/** The longest listed country code that starts these international digits. */
function countryOf(digits: string): PhoneCountry | undefined {
  return phoneCountries.filter(item => digits.startsWith(item.dial)).sort((a, b) => b.dial.length - a.dial.length)[0];
}

/** E.164 for a number that identifies itself, or null. */
export function parsePhone(raw: string): string | null {
  let value = cleanPhone(raw);
  if (value.startsWith('00')) value = '+' + value.slice(2);
  if (!value.startsWith('+')) {
    if (/^971\d{8,10}$/.test(value)) value = '+' + value;
    else if (/^0[234679]\d{7}$|^05\d{8}$/.test(value)) value = '+971' + value.slice(1);
    else if (/^5\d{8}$/.test(value)) value = '+971' + value;
    else return null;
  }
  const digits = value.slice(1);
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  const known = countryOf(digits);
  if (!known) return value; // A country this list does not carry: the E.164 shape is all that can be checked.
  let national = digits.slice(known.dial.length);
  // "+971 050 …" is a common slip: the trunk "0" is not part of an international number. Italy keeps its zero.
  if (national.startsWith('0') && known.iso !== 'IT') national = national.slice(1);
  if (known.iso === 'AE') return uaeNational.test(national) ? '+971' + national : null;
  const [min, max] = known.lengths;
  return national.length >= min && national.length <= max && (known.iso === 'IT' || !national.startsWith('0')) ? '+' + known.dial + national : null;
}

export function isPhone(raw: string): boolean { return parsePhone(raw) !== null; }
/** The contact number for an order: the pharmacy and its riders must be able to call it inside the UAE. */
export function isUaeMobile(raw: string): boolean { return /^\+9715\d{8}$/.test(parsePhone(raw) ?? ''); }

/** Splits a stored or typed value for the country picker. `iso` is '' for a code that is not listed, and the
 *  national part then keeps the whole "+…" number. A value that cannot be read stays in the national box as typed. */
export function splitPhone(value: string, fallback = defaultPhoneCountry): { iso: string; national: string } {
  const cleaned = cleanPhone(value).replace(/^00/, '+'), parsed = parsePhone(value);
  const international = parsed ?? (cleaned.startsWith('+') ? cleaned : null);
  if (!international) return { iso: fallback, national: value };
  const digits = international.slice(1), known = countryOf(digits);
  return known ? { iso: known.iso, national: digits.slice(known.dial.length) } : { iso: '', national: international };
}

/** Joins the picker's country and what was typed. A full "+…" or "00…" number (pasted, or filled by the browser) wins
 *  over the picker. Unreadable input is returned in a form that still fails validation, never silently repaired. */
export function composePhone(iso: string, typed: string): string {
  const value = cleanPhone(typed);
  if (!value) return '';
  if (value.startsWith('+') || value.startsWith('00')) return parsePhone(value) ?? value;
  const chosen = phoneCountry(iso);
  if (!chosen || !/^\d+$/.test(value)) return value;
  if (chosen.iso === 'AE' && /^971\d{8,10}$/.test(value)) return parsePhone('+' + value) ?? '+' + value;
  const international = '+' + chosen.dial + (chosen.iso === 'IT' ? value : value.replace(/^0/, ''));
  return parsePhone(international) ?? international;
}

/** "+971 50 123 4567": the country code set apart and the rest in short groups, so staff can read it aloud. */
export function formatPhone(value: string): string {
  const parsed = parsePhone(value);
  if (!parsed) return value.trim();
  const digits = parsed.slice(1), known = countryOf(digits);
  if (!known) return parsed;
  const national = digits.slice(known.dial.length);
  if (known.iso === 'AE') return `+971 ${national.slice(0, -7)} ${national.slice(-7, -4)} ${national.slice(-4)}`;
  const groups: string[] = [];
  let rest = national;
  while (rest.length > 4) { groups.push(rest.slice(0, 3)); rest = rest.slice(3); }
  return ['+' + known.dial, ...groups, rest].join(' ');
}

/** How a stored number is shown and dialled. Records from before this rule may hold a number with no country code:
 *  those are shown exactly as stored, can still be dialled, and get no WhatsApp link, because guessing a country could
 *  message a stranger. */
export function describePhone(value: string): { known: boolean; display: string; country: string | null; tel: string; whatsapp: string | null } {
  const parsed = parsePhone(value);
  if (!parsed) return { known: false, display: value.trim(), country: null, tel: cleanPhone(value).replace(/(?!^\+)\D/g, ''), whatsapp: null };
  return { known: true, display: formatPhone(parsed), country: countryOf(parsed.slice(1))?.name ?? null, tel: parsed, whatsapp: parsed.slice(1) };
}

/** Every way the same number may have been stored before and after E.164, for exact (indexed) order search. */
export function phoneSearchVariants(query: string): string[] {
  const cleaned = cleanPhone(query).replace(/(?!^\+)\D/g, ''), parsed = parsePhone(query);
  const values = [cleaned, cleaned.replace(/^\+/, ''), '+' + cleaned.replace(/^\+/, '')];
  if (parsed) {
    values.push(parsed, parsed.slice(1), '00' + parsed.slice(1));
    if (parsed.startsWith('+971')) values.push('0' + parsed.slice(4), parsed.slice(4));
  }
  return [...new Set(values.filter(Boolean))];
}
