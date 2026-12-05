import { couponSaveSchema, noCouponExclusions, type CouponRecord, type CouponSave } from '@almina/contracts';

const dubaiOffset = 4 * 3600000;
export const dubaiInput = (value: string | null | undefined) => value ? new Date(Date.parse(value) + dubaiOffset).toISOString().slice(0, 16) : '';
const dubaiValue = (value: string) => value ? new Date(value + '+04:00').toISOString() : null;

/** AED text to whole fils without floating-point arithmetic. Null when it is not an amount with at most two decimals. */
export function toMinor(value: string) {
  const match = /^(\d{1,7})(?:\.(\d{0,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}
const fromMinor = (value: number) => String(value / 100);
const noCategories = () => ({ mainCategoryIds: [] as string[], categoryIds: [] as string[], subcategoryIds: [] as string[] });

export type CouponDraft = {
  code: string; revision: number; enabled: boolean; listed: boolean; title: string; description: string;
  type: 'percent' | 'fixed'; amount: string; cap: string; minimum: string; limit: string; perCustomer: string; start: string; end: string;
  scope: 'all' | 'categories' | 'products'; productIds: string[]; categories: ReturnType<typeof noCategories>;
  excludedProductIds: string[]; excludedCategories: ReturnType<typeof noCategories>; excludeSaleItems: boolean;
};

/** A new coupon skips items already on offer and allows one use per customer; saved coupons keep what they have. */
export function couponDraft(coupon: CouponRecord | null): CouponDraft {
  if (!coupon) return { code: '', revision: 0, enabled: false, listed: false, title: '', description: '', type: 'percent', amount: '', cap: '', minimum: '0', limit: '', perCustomer: '1', start: '', end: '',
    scope: 'all', productIds: [], categories: noCategories(), excludedProductIds: [], excludedCategories: noCategories(), excludeSaleItems: true };
  const { scope, discount, exclude } = coupon;
  return {
    code: coupon.code, revision: coupon.revision, enabled: coupon.enabled, listed: coupon.listed, title: coupon.title, description: coupon.description,
    type: discount.type, amount: fromMinor(discount.type === 'percent' ? discount.basisPoints : discount.amountMinor),
    cap: discount.type === 'percent' && discount.capMinor !== null ? fromMinor(discount.capMinor) : '',
    minimum: fromMinor(coupon.minimumMinor), limit: coupon.maximumUses === null ? '' : String(coupon.maximumUses),
    perCustomer: coupon.perCustomerLimit === null ? '' : String(coupon.perCustomerLimit), start: dubaiInput(coupon.startsAt), end: dubaiInput(coupon.endsAt),
    scope: scope.type, productIds: scope.type === 'products' ? scope.productIds : [],
    categories: scope.type === 'categories' ? { mainCategoryIds: scope.mainCategoryIds, categoryIds: scope.categoryIds, subcategoryIds: scope.subcategoryIds } : noCategories(),
    excludedProductIds: exclude.productIds,
    excludedCategories: { mainCategoryIds: exclude.mainCategoryIds, categoryIds: exclude.categoryIds, subcategoryIds: exclude.subcategoryIds },
    excludeSaleItems: coupon.excludeSaleItems,
  };
}

export type CouponErrors = Partial<Record<'code' | 'amount' | 'cap' | 'minimum' | 'limit' | 'perCustomer' | 'end' | 'title' | 'scope', string>>;
const whole = (value: string, max: number) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;

export function readCouponDraft(draft: CouponDraft): { errors: CouponErrors; value: CouponSave | null } {
  const errors: CouponErrors = {};
  const code = draft.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(code) || /^AM-[A-F0-9]{24}$/.test(code)) errors.code = 'Use 3 to 32 letters, digits or hyphens, starting with a letter or digit.';
  const amount = toMinor(draft.amount), cap = draft.cap.trim() ? toMinor(draft.cap) : null, minimum = toMinor(draft.minimum);
  if (draft.type === 'percent' && (amount === null || amount < 100 || amount > 10000)) errors.amount = 'Enter a percentage from 1 to 100.';
  if (draft.type === 'fixed' && (amount === null || amount < 1 || amount > 100_000_000)) errors.amount = 'Enter an amount in AED above 0, with at most two decimals.';
  if (draft.type === 'percent' && draft.cap.trim() && (cap === null || cap < 1 || cap > 100_000_000)) errors.cap = 'Enter an amount in AED above 0, or leave it empty.';
  if (minimum === null || minimum > 100_000_000) errors.minimum = 'Enter 0 or an amount in AED.';
  if (draft.limit && !whole(draft.limit, 1_000_000)) errors.limit = 'Enter a whole number of uses, or leave it empty.';
  if (draft.perCustomer && !whole(draft.perCustomer, 1000)) errors.perCustomer = 'Enter 1 to 1000, or leave it empty.';
  if (draft.start && draft.end && draft.end <= draft.start) errors.end = 'The end must be after the start.';
  if (draft.listed && !draft.title.trim()) errors.title = 'Add a title before showing this coupon in the offers list.';
  if (draft.scope === 'products' && !draft.productIds.length) errors.scope = 'Choose at least one product, or apply the coupon to all products.';
  if (draft.scope === 'categories' && !Object.values(draft.categories).some(ids => ids.length)) errors.scope = 'Choose at least one category, or apply the coupon to all products.';
  if (Object.keys(errors).length) return { errors, value: null };
  const parsed = couponSaveSchema.safeParse({
    code, revision: draft.revision, enabled: draft.enabled, listed: draft.listed, title: draft.title, description: draft.description,
    discount: draft.type === 'fixed' ? { type: 'fixed', amountMinor: amount } : { type: 'percent', basisPoints: amount, capMinor: cap },
    minimumMinor: minimum, maximumUses: draft.limit ? Number(draft.limit) : null, perCustomerLimit: draft.perCustomer ? Number(draft.perCustomer) : null,
    startsAt: dubaiValue(draft.start), endsAt: dubaiValue(draft.end),
    // Category rules saved here count every place a product is listed in.
    scope: draft.scope === 'products' ? { type: 'products', productIds: draft.productIds }
      : draft.scope === 'categories' ? { type: 'categories', ...draft.categories, allPlaces: true } : { type: 'all' },
    exclude: { ...noCouponExclusions(), productIds: draft.excludedProductIds, ...draft.excludedCategories },
    excludeSaleItems: draft.excludeSaleItems,
  });
  return parsed.success ? { errors, value: parsed.data } : { errors: { code: 'Some values are not valid. Check the highlighted fields and dates.' }, value: null };
}
