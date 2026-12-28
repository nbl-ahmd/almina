import { customerInputSchema, deliveryDetailsMissing } from '@almina/contracts';
import { cleanPhone, parsePhone } from '@almina/contracts/phone';
import type { Locale } from '../i18n';
export const detailFields = ['name', 'mobile', 'whatsapp', 'email', 'emirate', 'city', 'address', 'buildingname', 'coordinates'] as const;
export type DetailField = typeof detailFields[number];
/** The E.164 form when the number can be read; otherwise the cleaned text, which fails validation. */
export function normalizeCheckoutMobile(value:string){return parsePhone(value)??cleanPhone(value);}
/** What is submitted: E.164, and no separate WhatsApp number when it is the phone number. */
export function normalizeContactNumbers(data:Record<string,unknown>){
  if(typeof data.mobile==='string')data.mobile=normalizeCheckoutMobile(data.mobile);
  if(typeof data.whatsapp==='string'){data.whatsapp=normalizeCheckoutMobile(data.whatsapp);if(data.whatsapp===data.mobile)delete data.whatsapp;}
  return data;
}
export function detailError(field: DetailField, value: unknown, locale: Locale): string | undefined {
  // A pin helps the rider but a full written address is enough. One left outside the UAE is still a mistake worth stopping for.
  if (field === 'coordinates' && !value) return;
  if (field === 'buildingname' || field === 'coordinates') {
    if (!deliveryDetailsMissing({ [field]: value } as Parameters<typeof deliveryDetailsMissing>[0]).includes(field)) return;
  } else if (customerInputSchema.shape[field].safeParse(value).success) return;
  const labels: Record<DetailField, [string, string]> = {
    name: ['Enter your full name.', 'أدخل اسمك الكامل.'],
    mobile: ['Enter a UAE mobile number, for example 50 123 4567.', 'أدخل رقم هاتف متحرك إماراتي، مثل 50 123 4567.'],
    buildingname: ['Enter your building name or villa number.', 'أدخل اسم المبنى أو رقم الفيلا.'],
    coordinates: ['Set your delivery location: use your current location or choose it on the map.', 'حدد موقع التوصيل: استخدم موقعك الحالي أو اختره على الخريطة.'],
    whatsapp: ['Choose the country code and enter the full WhatsApp number.', 'اختر رمز الدولة وأدخل رقم واتساب كاملاً.'],
    email: ['Enter a valid email address for your order confirmation.', 'أدخل بريداً إلكترونياً صحيحاً لتأكيد طلبك.'],
    emirate: ['Choose your emirate.', 'اختر الإمارة.'],
    city: ['Enter your city or area.', 'أدخل المدينة أو المنطقة.'],
    address: ['Enter your street address.', 'أدخل عنوان الشارع.'],
  };
  return labels[field][locale === 'ar' ? 1 : 0];
}
/** For the one case that needs a pin: the pharmacy's own delivery areas are on and the server asks where the address is. */
export const pinNeeded = (locale: Locale) => locale === 'ar'
  ? 'نحتاج موقعك على الخريطة للتأكد من أننا نوصل إلى عنوانك: استخدم موقعك الحالي أو اختره على الخريطة.'
  : 'We need your spot on the map to check we deliver there: use your current location or choose it on the map.';
export function detailErrors(values: Record<string, unknown>, locale: Locale) {
  const errors: Partial<Record<DetailField, string>> = {};
  for (const field of detailFields) { const message = detailError(field, values[field], locale); if (message) errors[field] = message; }
  return errors;
}
