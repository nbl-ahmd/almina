import { deliveryPointSchema, zoneDeliverySchema } from './delivery-zones';
import {searchAttributionSchema} from './search';
import { marketingAttribution } from './marketing-attribution';
import { metaSignal } from './meta-signal';
import { z } from 'zod';
import { couponCodeSchema, appliedCouponSchema } from './coupons';
import { rakDeliveryAreas } from './rak-delivery-areas';
import { isPhone, isUaeMobile } from './phone';

const id = z.string().regex(/^[a-fA-F0-9]{24}$/).transform(value => value.toLowerCase());
const shortText = z.string().trim().max(200);
export const orderStatusSchema = z.enum(['pending', 'confirmed', 'packed', 'dispatched', 'cancelled', 'refunded']);
/** A number that says which country it belongs to (or has a UAE local shape). The server stores it as E.164. */
export const phoneInputSchema = z.string().trim().max(32).refine(isPhone);
/** The phone on an account, saved address or order is a UAE mobile. WhatsApp may be any country. */
export const contactPhoneSchema = z.string().trim().max(32).refine(isUaeMobile);
/** What a rider needs to find a new retail delivery, beyond the written address. */
export function deliveryDetailsMissing(customer: { buildingname?: string | undefined; coordinates?: { latitude: number; longitude: number } | undefined }) {
  const point = customer.coordinates, missing: ('buildingname' | 'coordinates')[] = [];
  if (!/[\p{L}\p{N}]/u.test(customer.buildingname ?? '')) missing.push('buildingname');
  // A generous box around the UAE: it catches a pin left in another country, not one near a border.
  if (!point || point.latitude < 22.4 || point.latitude > 26.4 || point.longitude < 51 || point.longitude > 56.7) missing.push('coordinates');
  return missing;
}
export const customerInputSchema = z.object({
  coordinates: deliveryPointSchema.optional(),
  name: shortText.min(1), mobile: z.string().regex(/^\+?[0-9]{9,15}$/), email: z.email().max(254),
  emirate: shortText.min(1), city: shortText.min(1), address: z.string().trim().min(1).max(1000),
  buildingname: shortText.default(''), flatno: shortText.default(''), note: z.string().max(1000).default(''),
  maplink: z.union([z.literal(''), z.url().max(2048).refine(value => value.startsWith('https://'))]).default(''),
  payment: z.enum(['cash', 'card', 'stripe']),
  /** Only when WhatsApp is on a different number; absent means the same as `mobile`. */
  whatsapp: phoneInputSchema.optional(),
}).strict();
/** Order submissions also accept the older loose shape, so a retry or a paid card session saved before numbers were
 *  validated still completes. A NEW order is checked against `phoneInputSchema` by the order service. */
const submittedCustomerSchema = customerInputSchema.extend({
  mobile: z.string().max(32).refine(value => isPhone(value) || /^\+?[0-9]{9,15}$/.test(value)),
});
const items = z.array(z.object({ productId: id, quantity: z.number().int().min(1).max(1000) }).strict()).min(1).max(100);
export const couponPreviewInputSchema = z.object({ items, couponCode: couponCodeSchema }).strict();
export const quoteInputSchema = z.object({ customer: submittedCustomerSchema, items, couponCode: couponCodeSchema.optional(), voucherCode:z.string().regex(/^AM-[A-F0-9]{24}$/).optional() }).strict();
// Optional only for retained legacy clients; the Next gateway requires acknowledgment.
// Opt-ins ticked at checkout. Grants only: an unticked box never withdraws an earlier choice. Outside the order fingerprint.
export const checkoutMarketingConsentSchema = z.object({ email: z.boolean(), whatsapp: z.boolean() }).strict();
export const checkoutInputSchema = quoteInputSchema.extend({ idempotencyKey: z.uuid(), marketingConsent: checkoutMarketingConsentSchema.optional(), searchAttribution:searchAttributionSchema.optional(), marketingAttribution: z.unknown().transform(marketingAttribution).optional(), metaSignal: z.unknown().transform(metaSignal).optional(), acceptedQuoteHash: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict();
/** Why staff cancelled an order. The customer is told in plain words (see the cancellation e-mail). */
export const cancelReasonSchema = z.enum(['out_of_stock', 'unreachable', 'customer_request', 'unable_to_deliver', 'other']);
export type CancelReason = z.infer<typeof cancelReasonSchema>;
export const handledBySchema = z.preprocess(value => value === '' ? undefined : value, z.string().trim().min(2).max(60).regex(/^[\p{L}][\p{L}\p{M} .'’-]*$/u).optional());
export const statusInputSchema = z.object({ status: orderStatusSchema,
  cancelReason: cancelReasonSchema.optional(),
  /** Optional line from the pharmacy, shown to the customer in the cancellation e-mail. */
  cancelNote: z.preprocess(value => value === '' ? undefined : value, z.string().trim().min(1).max(80).optional()),
  billno: z.string().regex(/^\d{5,30}$/).optional(), billamount: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER / 100).refine(value => /^\d+(\.\d{1,2})?$/.test(String(value))).optional(),
  /** The person who did this step. Store logins are shared between people and shifts, so a branch login must say who. */
  handledBy: handledBySchema,
}).strict();
/** Decision on a cancellation that staff asked for: an administrator declines it, naming who is deciding. */
export const cancellationDecisionSchema = z.object({ handledBy: handledBySchema }).strict();
const minor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const lineSnapshotSchema = z.object({
  familyKey:z.string().max(80).optional(),variantLabel:z.string().max(500).optional(),
  productId: id, sku: z.string(), barcode: z.string().nullable(), name: z.string(), quantity: z.number().int().positive(),
  unitPriceMinor: minor, salePriceMinor: minor.nullable(), discountMinor: minor, voucherDiscountMinor:minor.optional(), couponDiscountMinor:minor.optional(),
  taxRateBps: z.number().int().nonnegative(), taxMinor: minor, lineTotalMinor: minor,
}).strict();
export const quoteDtoSchema = z.object({ delivery: zoneDeliverySchema.optional(), deliveryWaiver: z.object({ rule: z.literal('radius'), distanceM: z.number().int().nonnegative() }).strict().optional(), currency: z.literal('AED'), policyVersion: z.string(),
  vatMode: z.enum(['inclusive', 'exclusive']), coupon: appliedCouponSchema.optional(), voucher:z.object({code:z.string().regex(/^AM-[A-F0-9]{24}$/),discountMinor:minor}).strict().optional(), lines: z.array(lineSnapshotSchema),
  subtotalMinor: minor, discountMinor: minor, taxMinor: minor, deliveryFeeMinor: minor,
  /** Which published rate set the delivery fee. Absent on quotes created before per-place rates. */
  deliveryRate: z.object({ source: z.enum(['emirate', 'area']), areaId: z.string().max(100).optional() }).strict().optional(),
  minimumOrderMinor: minor, totalMinor: minor,
}).strict();
export const checkoutDtoSchema = z.object({ id, orderId: z.string(), status: orderStatusSchema,
  createdAt: z.iso.datetime().optional(), totals: quoteDtoSchema, replayed: z.boolean() }).strict();
export const commercePolicySchema = z.object({
  active: z.literal(true), version: z.string().min(1).max(100), currency: z.literal('AED'),
  vatMode: z.enum(['inclusive', 'exclusive']), vatRateBps: z.number().int().min(0).max(10000),
  minimumOrderMinor: minor, cancellationRestocks: z.boolean(),
  delivery: z.array(z.object({ emirate: shortText.min(1), feeMinor: minor, freeAboveMinor: minor.optional() }).strict()).min(1).max(20),
  // Optional per-place rates inside Ras al-Khaimah. They replace the emirate fee for that named area (the
  // free-above threshold is inherited from the emirate when left blank). Older documents have none.
  areaFees: z.array(z.object({ areaId: z.string().refine(value => rakDeliveryAreas.some(area => area.id === value)), feeMinor: minor, freeAboveMinor: minor.optional() }).strict())
    .max(400).refine(rows => new Set(rows.map(row => row.areaId)).size === rows.length, 'Each area can have one rate').optional(),
}).strict();
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;
export type QuoteInput = z.infer<typeof quoteInputSchema>;
export type CommercePolicy = z.infer<typeof commercePolicySchema>;
export type Quote = z.infer<typeof quoteDtoSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const stripePaymentStateSchema=z.enum(['awaiting_payment','paid','expired','refunded','partially_refunded','refund_pending','disputed']);
export const stripeCheckoutDtoSchema = z.object({
  orderId: z.string(), state: stripePaymentStateSchema,
  checkoutUrl: z.url().refine(value => { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com' && !url.username && !url.password; }).nullable(),
  createdAt: z.iso.datetime().optional(), testMode: z.boolean(), totals:quoteDtoSchema, paymentReceived:z.boolean(),
}).strict();
export const stripeStatusInputSchema = z.object({ idempotencyKey: z.uuid() }).strict();
