import { couponAllocation, consumeCoupon, releaseCoupon } from '../coupons/service.js';
import { guardCouponAttempts, assertCouponAttempts, recordCouponFailure } from '../coupons/attempts.js';
import { couponPreviewInputSchema } from '@almina/contracts';
import { applyZoneQuote, restoreBranch, deliverySettings } from '../delivery/service.js';
import { resolveDeliveryArea } from '@almina/contracts';
import { branchOrderFilter, stampOrderRouting } from './routing.js';
import {verifiedSearchAttribution} from '../search/analytics.js';
import {readSearchEnvironment} from '../search/config.js';
import { visibleToRetail, wholesaleBusinessFields } from '@almina/contracts';
import { prepareWholesaleProducts, wholesaleIdentity } from '../wholesale/repository.js';
type WholesaleCustomer={id:string;email:string};
import { voucherAllocation,consumeVoucher,reverseOrderRewards } from '../growth/rewards.js';
import { assertServiceable } from '../growth/branches.js';
import { familyProfile, familyFieldNames, variantLabel } from '@almina/contracts';
import { createHash } from 'node:crypto';
import { ObjectId, type Db, type Document, type ClientSession } from 'mongodb';
import { checkoutInputSchema, quoteInputSchema, commercePolicySchema, statusInputSchema, parsePhone, isUaeMobile, deliveryDetailsMissing, type CheckoutInput,
  type QuoteInput, type CommercePolicy, type Quote, type OrderStatus, type Staff, quoteDtoSchema } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { historicalStatus } from './status.js';
export { historicalStatus } from './status.js';
import { orderFilter } from './repository.js';
import { applyCheckoutConsent } from '../growth/consent.js';
import { adjustOrder } from './adjustment.js';
import { effectiveOrder } from './effective.js';
import { queueCustomerUpdate } from './customer-updates.js';
import { requestCancellation, declineCancellation } from './cancellation.js';
import { metaCapiEnabled } from '../notifications/meta-purchase.js';

const options = { maxTimeMS: 3000 };
export function quoteHash(quote: Quote) {
  return createHash('sha256').update(JSON.stringify(quoteDtoSchema.parse(quote))).digest('hex');
}
const transitions: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'], confirmed: ['packed', 'cancelled'], packed: ['dispatched', 'cancelled'],
  dispatched: ['refunded'], cancelled: [], refunded: [],
};
export function moneyMinor(value: unknown): number {
  // Decimal conversion of legacy Number prices: reject fractions of a fils rather than silently rounding.
  const valueText = String(value);
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+(\.\d{1,2})?$/.test(valueText)) {
    throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
  }
  const [whole, fraction = ''] = valueText.split('.');
  const minor = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
  return safe(minor);
}
function safe(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
  return Number(value);
}
function roundedRatio(value: bigint, numerator: number, denominator: number): bigint {
  return (value * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator);
}
export function normalizeItems(input: QuoteInput['items']): QuoteInput['items'] {
  const quantities = new Map<string, number>();
  for (const item of input) {
    const quantity = (quantities.get(item.productId) ?? 0) + item.quantity;
    if (quantity > 1000) throw new HttpError(400, 'INVALID_REQUEST');
    quantities.set(item.productId, quantity);
  }
  return [...quantities].sort(([a], [b]) => a.localeCompare(b)).map(([productId, quantity]) => ({ productId, quantity }));
}
type BasketPricing = { items: QuoteInput['items']; customer: { emirate: string; city?: string | undefined } };
type AppliedDiscount = { code: string; allocation: Map<string, number> };
export function calculateQuote<T extends BasketPricing>(input: T, products: Document[], policy: CommercePolicy, voucher?: AppliedDiscount, coupon?: AppliedDiscount): Quote {
  const fee = policy.delivery.find(rule => rule.emirate === input.customer.emirate);
  if (!fee) throw new HttpError(400, 'INVALID_REQUEST');
  // A rate set for the customer's named Ras al-Khaimah area replaces the emirate fee; unmatched cities use the emirate fee.
  const areaId = resolveDeliveryArea({ city: input.customer.city, emirate: input.customer.emirate });
  const areaRate = areaId ? policy.areaFees?.find(rule => rule.areaId === areaId) : undefined;
  const byId = new Map(products.map(product => [String(product._id), product]));
  const lines = normalizeItems(input.items).map(item => {
    const product = byId.get(item.productId);
    if (!product || product.disabled === true || product.active === false || product.published === false || product.archivedAt !== undefined) {
      throw new HttpError(409, 'PRODUCT_UNAVAILABLE');
    }
    if (!Number.isSafeInteger(product.stock) || product.stock < item.quantity) throw new HttpError(409, 'INSUFFICIENT_STOCK');
    if (['disabled', 'active', 'published'].some(field => product[field] !== undefined && typeof product[field] !== 'boolean')) {
      throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
    }
    if (typeof product.name !== 'string' || !product.name || typeof product.product_id !== 'string' || !product.product_id
      || (product.vat !== undefined && typeof product.vat !== 'boolean')
      || (product.sale !== undefined && typeof product.sale !== 'boolean')) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
    const unitPriceMinor = moneyMinor(product.price);
    const salePriceMinor = product.sale === true ? moneyMinor(product.salePrice) : null;
    if (salePriceMinor !== null && salePriceMinor > unitPriceMinor) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
    const voucherDiscountMinor=voucher?.allocation.get(item.productId)??0;
    const couponDiscountMinor = coupon?.allocation.get(item.productId) ?? 0;
    const lineDiscount = voucherDiscountMinor + couponDiscountMinor;
    const original = BigInt(salePriceMinor ?? unitPriceMinor) * BigInt(item.quantity);
    if(!Number.isSafeInteger(lineDiscount)||lineDiscount<0||BigInt(lineDiscount)>original)throw new HttpError(503,'COMMERCE_UNAVAILABLE');
    const charged = original-BigInt(lineDiscount);
    const taxRateBps = product.vat === true ? policy.vatRateBps : 0;
    // Round VAT once per line, half up; inclusive tax is embedded and never added again.
    const tax = roundedRatio(charged, taxRateBps, policy.vatMode === 'inclusive' ? 10000 + taxRateBps : 10000);
    const family = familyProfile(product);
    return { ...item, ...(family?{familyKey:family.familyKey!,variantLabel:variantLabel(family)}:{}), sku: product.product_id, barcode: typeof product.barcode === 'string' ? product.barcode : null,
      name: product.name, unitPriceMinor, salePriceMinor, ...(voucher?{voucherDiscountMinor}:{}), ...(coupon?{couponDiscountMinor}:{}), taxRateBps, taxMinor: safe(tax),
      discountMinor: safe(BigInt(unitPriceMinor) * BigInt(item.quantity) - charged),
      lineTotalMinor: safe(charged + (policy.vatMode === 'exclusive' ? tax : 0n)) };
  });
  const sum = (field: 'taxMinor' | 'discountMinor' | 'lineTotalMinor') => safe(lines.reduce((total, line) => total + BigInt(line[field]), 0n));
  const taxMinor = sum('taxMinor');
  const subtotalMinor = safe(lines.reduce((total, line) => total + BigInt(line.salePriceMinor ?? line.unitPriceMinor) * BigInt(line.quantity), 0n));
  if (subtotalMinor < policy.minimumOrderMinor) throw new HttpError(422, 'MINIMUM_ORDER');
  const freeAbove = areaRate ? areaRate.freeAboveMinor ?? fee.freeAboveMinor : fee.freeAboveMinor;
  const deliveryFeeMinor = freeAbove !== undefined && subtotalMinor >= freeAbove ? 0 : (areaRate ?? fee).feeMinor;
  return { ...(coupon ? { coupon: { code: coupon.code, discountMinor: lines.reduce((sum, line) => sum + (line.couponDiscountMinor ?? 0), 0) } } : {}), ...(voucher?{voucher:{code:voucher.code,discountMinor:lines.reduce((sum,line)=>sum+(line.voucherDiscountMinor??0),0)}}:{}), currency: 'AED', policyVersion: policy.version, vatMode: policy.vatMode, lines, subtotalMinor,
    discountMinor: sum('discountMinor'), taxMinor, deliveryFeeMinor, ...(areaRate ? { deliveryRate: { source: 'area' as const, areaId: areaRate.areaId } } : {}), minimumOrderMinor: policy.minimumOrderMinor,
    totalMinor: safe(BigInt(sum('lineTotalMinor')) + BigInt(deliveryFeeMinor)) };
}
function parse<T>(schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } }, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError(400, 'INVALID_REQUEST');
  return result.data;
}
async function policyFrom(db: Db, session?: ClientSession): Promise<CommercePolicy> {
  const doc = await db.collection<Document & { _id: string }>('commerce_policies').findOne({ _id: 'checkout' }, { ...options, ...(session ? { session } : {}) });
  if (!doc) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
  const { _id, ...policy } = doc; void _id;
  const parsed = commercePolicySchema.safeParse(policy);
  if (!parsed.success) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
  return parsed.data;
}
async function basketProducts(db: Db, items: QuoteInput['items'], session?: ClientSession) {
  const queryOptions = { ...options, ...(session ? { session } : {}) };
  const products:Document[] = await db.collection('products').find({ _id: { $in: items.map(item => new ObjectId(item.productId)) } },
    { ...queryOptions, projection: { ...Object.fromEntries(familyFieldNames.map(key=>[key,1])), product_id: 1, barcode: 1, name: 1, price: 1, sale: 1, salePrice: 1, vat: 1,
      stock: 1, disabled: 1, active: 1, published: 1, audience: 1, wholesaleAudience: 1, wholesaleTypeIds: 1, category: 1, subcategory: 1, placements: 1, productType:1, contentReviewed:1, archivedAt:1 } }).toArray();
  const categories = await db.collection('categories').find({ _id: { $in: products.map(product => product.category) }, disabled: { $ne: true } }, queryOptions).toArray();
  const visible = new Set(categories.map(category => String(category._id)));
  if (products.some(product => !visible.has(String(product.category)))) throw new HttpError(409, 'PRODUCT_UNAVAILABLE');
  return products;
}
async function quoteFrom(db: Db, input: QuoteInput, session?: ClientSession, customerId?:string, wholesale?:WholesaleCustomer) {
  const queryOptions = { ...options, ...(session ? { session } : {}) };
  const store = await db.collection('stores').findOne({}, queryOptions);
  if (store?.status !== 'open') throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
  if(!(await deliverySettings(db,session)).active)await assertServiceable(db, input.customer);
  let products = await basketProducts(db, input.items, session);
  if (input.couponCode && input.voucherCode) throw new HttpError(422, 'COUPON_COMBINATION');
  if(wholesale){if(input.voucherCode||input.couponCode||input.customer.email.trim().toLowerCase()!==wholesale.email.toLowerCase())throw new HttpError(403,'FORBIDDEN');products=(await prepareWholesaleProducts(db,wholesale,products,normalizeItems(input.items),session)).products;}
  if (!wholesale && products.some(product => !visibleToRetail(product))) throw new HttpError(409, 'PRODUCT_UNAVAILABLE');
  if (input.couponCode && !customerId) throw new HttpError(401, 'COUPON_SIGN_IN_REQUIRED');
  const policy=await policyFrom(db,session),base=calculateQuote(input,products,policy);
  if (input.couponCode) {
    const { allocation } = await couponAllocation(db, input.couponCode, products, base.lines, customerId!, session);
    const quote = await applyZoneQuote(db, input.customer, calculateQuote(input, products, policy, undefined, { code: input.couponCode, allocation }), session);
    if (input.customer.payment === 'stripe' && quote.totalMinor < 200) throw new HttpError(422, 'COUPON_PAYMENT_MINIMUM');
    return quote;
  }
  if(!input.voucherCode)return applyZoneQuote(db,input.customer,base,session);
  const {allocation}=await voucherAllocation(db,input.voucherCode,customerId,products,base.lines,session);
  return applyZoneQuote(db,input.customer,calculateQuote(input,products,policy,{code:input.voucherCode,allocation}),session);
}
function checkoutResult(doc: Document, replayed: boolean) {
  // Public response has no PII or idempotency secret, even on a retry.
  return { id: String(doc._id), orderId: doc.orderId as string, status: doc.status as OrderStatus, ...(doc.createdAt instanceof Date ? { createdAt: doc.createdAt.toISOString() } : {}), totals: doc.totals as Quote, replayed };
}
/**
 * Turned on only after the web that collects these details is live: an older web sends no pin or building, and refusing it would lose orders.
 */
const requireDetails = () => process.env.CHECKOUT_REQUIRE_DETAILS === 'true';
/** A new retail order needs a map pin inside the UAE and a building or villa, so the rider can find the door. */
function assertDeliverable(customer: CheckoutInput['customer']) {
  const missing = deliveryDetailsMissing(customer);
  if (missing.includes('coordinates')) throw new HttpError(422, 'DELIVERY_LOCATION_REQUIRED');
  if (missing.length) throw new HttpError(400, 'INVALID_REQUEST');
}
/** Numbers are stored as E.164. The request itself is left as sent, so retry fingerprints do not change. A separate
 *  WhatsApp number that turns out to be the same one is not stored. */
function storedContact(customer: CheckoutInput['customer']) {
  const { whatsapp: separate, ...rest } = customer;
  const mobile = parsePhone(rest.mobile) ?? rest.mobile, whatsapp = separate ? parsePhone(separate) ?? separate : undefined;
  // Staff pages and order emails open the map from this link, so a pin must never be stored without one.
  const pin = rest.coordinates, maplink = rest.maplink || (pin ? `https://www.google.com/maps/search/?api=1&query=${pin.latitude},${pin.longitude}` : '');
  return { ...rest, mobile, maplink, ...(whatsapp && whatsapp !== mobile ? { whatsapp } : {}) };
}
function requestHash(input: CheckoutInput,customerId?:string,wholesale?:WholesaleCustomer) {
  return createHash('sha256').update(JSON.stringify({ customer: input.customer, items: normalizeItems(input.items), ...(wholesale?{channel:'wholesale',owner:wholesale.id}:{}), ...(input.voucherCode?{voucherCode:input.voucherCode,customerId}:{} ), ...(input.couponCode ? { couponCode: input.couponCode } : {}) })).digest('hex');
}
export function createCommerceService(getDb: () => Promise<Db>, paymentGuard?:{beforeTransition:(id:string,input:{status:OrderStatus;handledBy?:string|undefined;cancelReason?:string|undefined;cancelNote?:string|undefined},staff:Staff)=>Promise<void>;afterDispatch?:(id:string)=>Promise<void>}) {
  return {
    async previewCoupon(raw: unknown, customerId?: string) {
      const { items, couponCode } = parse(couponPreviewInputSchema, raw);
      // Refused before any lookup, so a signed-out caller learns nothing about which codes exist.
      if (!customerId) throw new HttpError(401, 'COUPON_SIGN_IN_REQUIRED');
      const db = await getDb();
      const products = await basketProducts(db, items);
      if (products.some(product => !visibleToRetail(product))) throw new HttpError(409, 'PRODUCT_UNAVAILABLE');
      const policy = await policyFrom(db);
      const { lines } = calculateQuote({ items, customer: { emirate: policy.delivery[0]!.emirate } }, products, { ...policy, minimumOrderMinor: 0 });
      const { discountMinor } = await guardCouponAttempts(db, customerId, () => couponAllocation(db, couponCode, products, lines, customerId));
      return { code: couponCode, discountMinor };
    },
    async quote(raw: unknown,customerId?:string,wholesale?:WholesaleCustomer) {
      const input = parse(quoteInputSchema, raw);
      // Also covers card payments, which are quoted before any money moves.
      if (!wholesale && requireDetails()) assertDeliverable(input.customer);
      const db = await getDb(), build = () => quoteFrom(db, input,undefined,customerId,wholesale);
      return input.couponCode && customerId && !wholesale ? guardCouponAttempts(db, customerId, build) : build();
    },
    async checkout(raw: unknown,customerId?:string,wholesale?:WholesaleCustomer, stripeReservation?: {sessionId:string; attemptId:string; expiresAt:Date; testMode?:boolean}, requestContext?: { ip?: string | undefined; userAgent?: string | undefined }) {
      const input = parse(checkoutInputSchema, raw);
      if (input.couponCode && !input.acceptedQuoteHash) throw new HttpError(400, 'INVALID_REQUEST');
      if (input.customer.payment === 'stripe' && (!stripeReservation || wholesale || input.voucherCode)) throw new HttpError(400, 'INVALID_REQUEST');
      if (input.customer.payment !== 'stripe' && stripeReservation) throw new HttpError(400, 'INVALID_REQUEST');
      input.items = normalizeItems(input.items);
      const fingerprint = requestHash(input,customerId,wholesale);
      const key = createHash('sha256').update(input.idempotencyKey).digest('hex');
      const db = await getDb();
      const session = db.client.startSession();
      async function prior(session?: ClientSession) {
        const receipt = await db.collection<Document & { _id: string }>('checkout_requests').findOne({ _id: key }, { ...options, ...(session ? { session } : {}) });
        if (!receipt) return null;
        if (receipt.fingerprint !== fingerprint) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
        const order = await db.collection('orders').findOne({ _id: receipt.orderId }, { ...options, ...(session ? { session } : {}) });
        if (!order) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
        // Another account may not take over a coupon order. A retry after the session ended still replays, so it cannot
        // be mistaken for a refusal and ordered twice.
        if (customerId && typeof order.couponCustomerId === 'string' && order.couponCustomerId !== customerId) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
        return checkoutResult(order, true);
      }
      let outcome: ReturnType<typeof checkoutResult> | undefined;
      try {
        // Driver 5 (legacy) returns commit metadata; driver 7 returns the callback value. Capture only after commit.
        await session.withTransaction(async () => {
          outcome = undefined;
          const wholesaleAccess=wholesale?await wholesaleIdentity(db,wholesale.id,wholesale.email,session):null;
          const previous = await prior(session);
          if (previous) { outcome = previous; return; }
          // New orders need a number staff can actually dial. Checked after the replay test, and never for a card payment
          // that already reserved (its number was checked when the quote was taken), so nothing placed or paid is lost.
          if (!stripeReservation && requireDetails()) {
            if (!isUaeMobile(input.customer.mobile)) throw new HttpError(400, 'INVALID_REQUEST');
            if (!wholesale) assertDeliverable(input.customer);
          }
          if (stripeReservation && stripeReservation.expiresAt.getTime() <= Date.now()) throw new HttpError(409, 'INVALID_TRANSITION');
          // After the replay check: a retry of a placed order is never blocked by the code-attempt limit.
          if (input.couponCode && customerId && !wholesale) await assertCouponAttempts(db, customerId);
          const totals = await quoteFrom(db, input, session,customerId,wholesale);
          if (input.acceptedQuoteHash && input.acceptedQuoteHash !== quoteHash(totals)) {
            throw new HttpError(409, 'PRICE_CHANGED');
          }
          const _id = new ObjectId();
          const now = new Date();
          if (totals.coupon) await consumeCoupon(db, session, totals.coupon.code, customerId!);
          if(input.voucherCode)await consumeVoucher(db,session,input.voucherCode,customerId!,_id);
          // Claim key before stock changes. _id has a built-in unique index; receipt and order commit together.
          await db.collection<Document & { _id: string }>('checkout_requests').insertOne({ _id: key, fingerprint, orderId: _id, createdAt: now }, { session });
          for (const item of input.items) {
            const result = await db.collection('products').updateOne({ _id: new ObjectId(item.productId), stock: { $gte: item.quantity },
              disabled: { $ne: true }, active: { $ne: false }, published: { $ne: false }, archivedAt:{$exists:false} },
            { $inc: { stock: -item.quantity } }, { ...options, session });
            if (result.modifiedCount !== 1) throw new HttpError(409, 'INSUFFICIENT_STOCK');
          }
          const counter = db.collection<Document & { _id: string }>('commerce_counters');
          const allocated = await counter.updateOne({ _id: 'orders', ready: true, value: { $lt: Number.MAX_SAFE_INTEGER } },
            { $inc: { value: 1 } }, { ...options, session });
          if (allocated.modifiedCount !== 1) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
          const sequence = await counter.findOne({ _id: 'orders' }, { ...options, session });
          if (!Number.isSafeInteger(sequence?.value)) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
          const orderId = `OD${sequence!.value}`;
          if (await db.collection('orders').findOne({ orderId }, { ...options, session, projection: { _id: 1 } })) {
            throw new HttpError(503, 'COMMERCE_UNAVAILABLE'); // Never advance past an unreviewed counter collision.
          }
          // Reporting only: sanitized by the contract, retail only, and outside the fingerprint, totals, stock and replay result.
          const marketing = wholesale ? undefined : input.marketingAttribution;
          // Which branch owns the order is decided here, once, in the same transaction, and never recomputed on replay.
          const branchRouting = await stampOrderRouting(db, session, { customer: input.customer, delivery: totals.delivery });
          const order = { _id, ...(marketing ? { marketingAttribution: marketing } : {}), ...(totals.delivery ? { deliveryAssignment: totals.delivery } : {}), ...(branchRouting ? { branchRouting } : {}), routing: { version: 1, areaId: resolveDeliveryArea(input.customer), revision: 0 }, ...(stripeReservation ? {payment: {provider:'stripe', testMode:stripeReservation.testMode??true, state:'awaiting_payment', ...stripeReservation}} : {}), ...(wholesaleAccess?{channel:'wholesale',wholesale:{...Object.fromEntries(Object.keys(wholesaleBusinessFields).filter(key=>wholesaleAccess.account[key]!==undefined).map(key=>[key,wholesaleAccess.account[key]])),accountId:wholesaleAccess.account._id,typeId:wholesaleAccess.type._id,businessName:wholesaleAccess.account.businessName,accountRevision:wholesaleAccess.account.revision}}:{}), customerEmailKey:input.customer.email.trim().toLowerCase(), ...(customerId?{customerId}:{}), ...(totals.coupon?{couponCustomerId:customerId}:{}), schemaVersion: 2, orderId, status: 'pending', statusHistory: [{ status: 'pending', at: now }],
            createdAt: now, lines: totals.lines, totals, inventory: { source: 'main', deducted: true, restored: false },
            cancellationRestocks: (await policyFrom(db, session)).cancellationRestocks,
            // Compatibility values are derived only here, never from the browser.
            dispatched: false, canceled: false,
            customer: { ...storedContact(input.customer), totalprice: (totals.subtotalMinor + totals.discountMinor - (totals.voucher?.discountMinor??0) - (totals.coupon?.discountMinor ?? 0)) / 100 + '',
              totalSalePrice: totals.subtotalMinor / 100, totalVat: totals.taxMinor / 100,
              deliveryFee: totals.deliveryFeeMinor / 100, totalAmount: totals.totalMinor / 100 },
            cartItems: input.items.map(item => ({ _id: new ObjectId(item.productId), quantity: item.quantity })) };
          await db.collection('orders').insertOne(order, { session });
          // Anonymous attribution participates in the same commit; no query/customer/order identity is copied into analytics.
          // It cannot alter the commerce fingerprint, price, stock, totals or replay behavior.
          if(!stripeReservation&&!wholesale&&input.searchAttribution?.length&&readSearchEnvironment(process.env).SEARCH_ANALYTICS_ENABLED){
            const attribution=await verifiedSearchAttribution(db,input.searchAttribution,input.items.map(item=>item.productId),session);
            for(const row of attribution){const line=totals.lines.find(item=>item.productId===row.productId)!;
              const receipt=createHash('sha256').update(`${_id}:${row.searchId}:${row.productId}`).digest('hex');
              await db.collection<Document&{_id:string}>('search_events').insertOne({_id:receipt,event:'search_purchase',searchId:row.searchId,productId:row.productId,position:row.position,revenueMinor:line.lineTotalMinor,createdAt:now,expiresAt:new Date(now.getTime()+30*86400000)}, {session});
              await db.collection<Document&{_id:string}>('search_sessions').updateOne({_id:row.searchId},{$addToSet:{events:'search_purchase'},$inc:{revenueMinor:line.lineTotalMinor}},{session});
            }
          }

          if (!stripeReservation) await db.collection<Document & { _id: string }>('order_outbox').insertOne({ _id: `confirmation:${_id}`, orderId: _id, type: 'confirmation',
            state: 'pending', attempts: 0, createdAt: now }, { session });
          outcome = checkoutResult(order, false);
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
        if (!outcome) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
        // Server-side Meta purchase: only for a shopper who allowed analytics (the browser attaches the block), only retail, only while switched on.
        // After the commit and best-effort, in its own collection, so it can never fail or alter an order. A card order waits there until paid.
        if (!outcome.replayed && !wholesale && input.metaSignal && metaCapiEnabled()) {
          try {
            const created = new Date();
            await db.collection<Document & { _id: string }>('meta_purchase_jobs').insertOne({ _id: `meta:${outcome.id}`, orderId: new ObjectId(outcome.id),
              eventId: input.metaSignal.eventId, ...(input.metaSignal.fbp ? { fbp: input.metaSignal.fbp } : {}), ...(input.metaSignal.fbc ? { fbc: input.metaSignal.fbc } : {}),
              ...(requestContext?.ip ? { ip: requestContext.ip } : {}), ...(requestContext?.userAgent ? { userAgent: requestContext.userAgent.slice(0, 400) } : {}),
              state: 'pending', attempts: 0, createdAt: created, expiresAt: new Date(created.getTime() + 8 * 86400000) });
          } catch { /* Reporting only: the order stands without it. */ }
        }
        // Opt-ins ticked at checkout. After the commit and best-effort: a consent write can never fail or undo a placed order,
        // and a replay records nothing twice.
        if (!outcome.replayed && !wholesale && input.marketingConsent && (input.marketingConsent.email || input.marketingConsent.whatsapp)) {
          try { await applyCheckoutConsent(db, { orderId: outcome.orderId, customerId, name: input.customer.name, email: input.customer.email, mobile: input.customer.whatsapp ?? input.customer.mobile, consent: input.marketingConsent }); }
          catch { /* The order stands; the shopper can opt in again from their account or the next order. */ }
        }
        return outcome;
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
          if(wholesale)await wholesaleIdentity(db,wholesale.id,wholesale.email);
          const previous = await prior();
          if (previous) return previous;
        }
        if (input.couponCode && customerId && !wholesale) await recordCouponFailure(db, customerId, error);
        throw error;
      } finally { await session.endSession(); }
    },
    async adjust(id: string, raw: unknown, staff: Staff) {
      if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, 'INVALID_REQUEST');
      // Re-reads a card payment from Stripe first, exactly as packing would.
      await paymentGuard?.beforeTransition(id, { status: 'packed' }, staff);
      return adjustOrder(await getDb(), id, raw, staff, !!paymentGuard);
    },
    async declineCancellation(id: string, raw: unknown, staff: Staff) {
      if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, 'INVALID_REQUEST');
      return declineCancellation(await getDb(), id, raw, staff);
    },
    async transition(id: string, raw: unknown, staff: Staff, legacyDispatch = false) {
      if (!/^[a-f0-9]{24}$/i.test(id)) throw new HttpError(400, 'INVALID_REQUEST');
      const input = parse(statusInputSchema, raw);
      if(input.status!=='cancelled'&&(input.cancelReason!==undefined||input.cancelNote!==undefined))throw new HttpError(400,'INVALID_REQUEST');
      if(input.status!=='dispatched'&&(input.billno!==undefined||input.billamount!==undefined))throw new HttpError(400,'INVALID_REQUEST');
      // Every step says who did it. A store login is shared by several people and shifts, so it must be typed there;
      // a personal account is recorded under its own name when the caller leaves it out.
      const handledBy = input.handledBy ?? (staff.accountType === 'branch' ? undefined : (staff.name || staff.username || 'Staff account'));
      if (!handledBy) throw new HttpError(400, 'INVALID_REQUEST');
      if (input.status === 'refunded' && staff.role !== 'admin') throw new HttpError(403, 'FORBIDDEN');
      if (input.status === 'cancelled') {
        // The customer is told why, so a cancellation always carries a reason.
        if (!input.cancelReason) throw new HttpError(400, 'INVALID_REQUEST');
        // Only an administrator cancels. Anyone else files a request that an administrator approves or declines, and that
        // request never touches stock, payment or the customer.
        if (staff.role !== 'admin') return requestCancellation(await getDb(), id, { ...input, handledBy }, staff);
      }
      await paymentGuard?.beforeTransition(id,{...input,handledBy},staff);
      const db = await getDb();
      const session = db.client.startSession();
      let outcome: { status: OrderStatus } | undefined;
      let refundDue = false;
      try {
        // Driver 5 (legacy) returns commit metadata; driver 7 returns the callback value. Capture only after commit.
        await session.withTransaction(async () => {
          outcome = undefined; refundDue = false;
          const order = await db.collection('orders').findOne({ ...await branchOrderFilter(db, staff, orderFilter({ limit: 1 }, staff), session), _id: new ObjectId(id) }, { ...options, session });
          if (!order) throw new HttpError(404, 'NOT_FOUND');
          const current = historicalStatus(order);
          if(order.payment?.provider==='stripe'){
            if(order.payment.testMode!==false||!paymentGuard)throw new HttpError(409,'INVALID_TRANSITION');
            if(current===input.status){outcome={status:input.status};return;}
          if(['cancelled','refunded'].includes(input.status)){
              if(order.payment.refundRequested&&order.payment.state==='refund_pending'&&current!=='legacy_conflict'){outcome={status:current};return;}
              throw new HttpError(409,'INVALID_TRANSITION');
            }
            if(order.payment.state!=='paid'||order.payment.refundRequested)throw new HttpError(409,'INVALID_TRANSITION');
          }
          if (current === 'legacy_conflict') throw new HttpError(409, 'INVALID_TRANSITION');
          // Replay of a status is a no-op and cannot mutate commercial snapshots or billing.
          if (current === input.status) { outcome = { status: current }; return; }
          // While staff are waiting for a decision on a cancellation, the order must not move on to the customer.
          if (order.cancellationRequest?.state === 'pending' && !['cancelled', 'refunded'].includes(input.status)) throw new HttpError(409, 'INVALID_TRANSITION');
          const path: OrderStatus[] = legacyDispatch && input.status === 'dispatched' && ['pending', 'confirmed', 'packed'].includes(current)
            ? (['confirmed', 'packed', 'dispatched'] as OrderStatus[]).slice(['pending', 'confirmed', 'packed'].indexOf(current)) : [input.status];
          let from = current;
          for (const next of path) {
            if (!transitions[from].includes(next)) throw new HttpError(409, 'INVALID_TRANSITION');
            from = next;
          }
          const fields: Document = { status: input.status, dispatched: ['dispatched', 'refunded'].includes(input.status), canceled: input.status === 'cancelled' };
          if (input.status === 'dispatched') {
            if (!input.billno || input.billamount === undefined) throw new HttpError(400, 'INVALID_REQUEST');
            const recorded = effectiveOrder(order).totals?.totalMinor ?? moneyMinor(order.customer?.totalAmount);
            if (moneyMinor(input.billamount) !== recorded) throw new HttpError(400, 'INVALID_REQUEST');
            fields.billno = input.billno; fields.billamount = recorded / 100;
            fields.handledBy = handledBy;
            // The money for units not supplied goes back once the rest has left; recorded here so it survives a restart.
            const owed = Number(order.adjustment?.refundMinor ?? 0);
            if (order.payment?.provider === 'stripe' && owed > 0) {
              fields['payment.partialRefund'] = { state: 'requested', amountMinor: owed, revision: order.adjustment.revision, requestedAt: new Date() };
              refundDue = true;
            }
          } else if (input.billno !== undefined || input.billamount !== undefined) throw new HttpError(400, 'INVALID_REQUEST');
          if (input.status === 'cancelled' && order.schemaVersion === 2 && order.cancellationRestocks === true && order.inventory?.deducted === true && order.inventory?.restored !== true) {
            for (const item of effectiveOrder(order).lines) {
              if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
              const restored = await db.collection('products').updateOne({ _id: new ObjectId(item.productId),
                stock: { $gte: 0, $lte: Number.MAX_SAFE_INTEGER - item.quantity, $mod: [1, 0] } }, { $inc: { stock: item.quantity } }, { ...options, session });
              if (restored.modifiedCount !== 1) throw new HttpError(409, 'INSUFFICIENT_STOCK');
            }
            await restoreBranch(db,session,effectiveOrder(order));
            fields['inventory.restored'] = true;
          }
          if (input.status === 'cancelled') {
            await releaseCoupon(db, session, order);
            // Kept on the order so staff can see later who cancelled it, who asked, why, and what the customer was told.
            fields.cancellation = { at: new Date(), actorId: new ObjectId(staff.id), handledBy, ...(input.cancelReason ? { reason: input.cancelReason } : {}), ...(input.cancelNote ? { note: input.cancelNote } : {}),
              ...(order.cancellationRequest?.state === 'pending' && order.cancellationRequest.handledBy ? { requestedBy: order.cancellationRequest.handledBy } : {}) };
            if (order.cancellationRequest?.state === 'pending') fields['cancellationRequest.state'] = 'approved';
          }
          if(['cancelled','refunded'].includes(input.status))await reverseOrderRewards(db,session,order);
          fields.statusHistory = [...(Array.isArray(order.statusHistory) ? order.statusHistory : []),
            ...path.map(status => ({ status, at: new Date(), actorId: new ObjectId(staff.id), handledBy }))];
          const predicate = order.status !== undefined ? { status: order.status } : { status: { $exists: false }, dispatched: order.dispatched ?? { $exists: false }, canceled: order.canceled ?? { $exists: false } };
          const updated = await db.collection<Document & { statusHistory?: Document[] }>('orders').updateOne({ _id: order._id, ...predicate }, { $set: fields }, { ...options, session });
          if (updated.modifiedCount !== 1) throw new HttpError(409, 'INVALID_TRANSITION');
          if (input.status === 'dispatched' && order.schemaVersion === 2) await queueCustomerUpdate(db, session, order._id, 'dispatch');
          if (input.status === 'cancelled' && order.schemaVersion === 2) await queueCustomerUpdate(db, session, order._id, 'cancellation');
          outcome = { status: input.status };
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
        if (!outcome) throw new HttpError(503, 'COMMERCE_UNAVAILABLE');
        // Best effort now; the payment reconciler retries the recorded request.
        if (refundDue) await paymentGuard?.afterDispatch?.(id).catch(() => undefined);
        return outcome;
      } finally { await session.endSession(); }
    },
  };
}

export { legacyOrderDto } from './legacy-dto.js';
