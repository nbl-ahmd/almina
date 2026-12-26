import type { Locale } from '../i18n';

const storageKey = 'almina.checkout.coupon.v1';

export function readCoupon() {
  try { return sessionStorage.getItem(storageKey) ?? ''; } catch { return ''; }
}

export function saveCoupon(code: string) {
  try {
    if (code) sessionStorage.setItem(storageKey, code);
    else sessionStorage.removeItem(storageKey);
  } catch { /* The coupon still works for this page when browser storage is unavailable. */ }
}

/** `RATE_LIMITED` is shared with other requests, so its coupon wording applies only while a code is being checked. */
export function couponRateLimited(locale: Locale) {
  return locale === 'ar' ? 'محاولات كثيرة لرموز غير صالحة. انتظر 15 دقيقة، أو أزل الرمز للمتابعة.' : 'Too many codes that didn’t work. Wait 15 minutes, or remove the code to continue.';
}

export function couponError(code: string, locale: Locale) {
  const ar = locale === 'ar';
  switch (code) {
    case 'COUPON_MINIMUM': return ar ? 'أضف المزيد من المنتجات المؤهلة لاستخدام هذا الرمز.' : 'Add more eligible items to meet this coupon’s minimum spend.';
    case 'COUPON_NOT_APPLICABLE': return ar ? 'هذا الرمز لا ينطبق على المنتجات في سلتك. قد تكون المنتجات التي عليها عروض أو بعض الفئات مستثناة. راجع شروط العرض.' : 'This coupon doesn’t apply to the items in your cart. Items already on offer or some categories may be excluded. Check the offer’s terms.';
    case 'COUPON_UNAVAILABLE': return ar ? 'هذا الرمز غير متاح لهذه السلة. تحقق من الرمز أو جرّب رمزًا آخر.' : 'This coupon is unavailable for this basket. Check the code or try another.';
    case 'COUPON_COMBINATION': return ar ? 'استخدم رمز خصم واحدًا أو قسيمة مكافآت واحدة لكل طلب.' : 'Use one coupon or reward voucher per order.';
    case 'COUPON_PAYMENT_MINIMUM': return ar ? 'الإجمالي بعد الخصم أقل من الحد الأدنى للدفع الإلكتروني. اختر طريقة دفع أخرى أو أزل الرمز.' : 'The discounted total is below the online payment minimum. Change payment method or remove the coupon.';
    case 'COUPON_SIGN_IN_REQUIRED': return ar ? 'سجّل الدخول لاستخدام رمز الخصم.' : 'Sign in to use a coupon code.';
    case 'COUPON_ALREADY_USED': return ar ? 'لقد استخدمت هذا الرمز بالحد المسموح لحسابك.' : 'You’ve already used this coupon the maximum number of times.';
    default: return '';
  }
}

/** True when every item is already sold below its catalogue price, so a code that skips offer items cannot apply. */
export const onlyOffers = (items: readonly { formerPrice: number | null }[]) => items.length > 0 && items.every(item => item.formerPrice !== null);
