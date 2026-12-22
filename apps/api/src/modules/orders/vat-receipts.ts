import { createHmac, timingSafeEqual } from 'node:crypto';
import { ObjectId, type Db, type Document, type Filter } from 'mongodb';
import { taxIssuersSchema, vatReceiptSchema, type TaxIssuer, type TaxIssuers, type VatReceipt } from '@almina/contracts';
import { HttpError } from '../../errors.js';
import { readOrderRouting } from './routing.js';
import { effectiveOrder } from './effective.js';

/** Tax invoices for online orders (the "receipt" names in code and URLs predate the title; links already emailed keep them).
 *  The branch till prints a bill; staff enter its number at dispatch. This invoice carries that number and the issuing
 *  branch's legal name and TRN, so it is the same supply under the same number, never a second sequence.
 *  See docs/migration/TAX_INVOICE_2026-12-22.md.
 *  Amounts are copied from the order's frozen totals, never recomputed. The issuer is frozen on first issue, so later edits to
 *  a branch's VAT details never change a receipt already given out. */
const query = { maxTimeMS: 3000 };
const settingsId = 'tax-issuers';

export async function readTaxIssuers(db: Db): Promise<TaxIssuers> {
  const row = await db.collection<Document & { _id: string }>('growth_settings').findOne({ _id: settingsId }, query);
  if (!row) return { revision: 0, defaultIssuer: null, branches: [] };
  const parsed = taxIssuersSchema.safeParse({ revision: row.revision, defaultIssuer: row.defaultIssuer ?? null, branches: row.branches ?? [] });
  if (!parsed.success) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
  return parsed.data;
}

/** Admin only (enforced by the route). Revisioned: a stale editor gets a conflict instead of overwriting newer details. */
export async function saveTaxIssuers(db: Db, raw: unknown, actor: string): Promise<TaxIssuers> {
  if (!ObjectId.isValid(actor)) throw new HttpError(400, 'INVALID_REQUEST');
  const parsed = taxIssuersSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, 'INVALID_REQUEST');
  const routing = await readOrderRouting(db), stored = await readTaxIssuers(db);
  const known = (id: string) => routing.branches.some(branch => branch.id === id);
  // A removed branch's row is dropped quietly (a receipt already issued keeps its own snapshot); an id that never existed is refused.
  if (parsed.data.branches.some(branch => !known(branch.branchId) && !stored.branches.some(row => row.branchId === branch.branchId))) throw new HttpError(400, 'INVALID_REQUEST');
  const value = { ...parsed.data, branches: parsed.data.branches.filter(branch => known(branch.branchId)) };
  try {
    const result = await db.collection<Document & { _id: string }>('growth_settings').updateOne({ _id: settingsId, revision: value.revision },
      { $set: { defaultIssuer: value.defaultIssuer, branches: value.branches, revision: value.revision + 1, updatedAt: new Date(), updatedBy: actor } }, { upsert: value.revision === 0 });
    if (!result.matchedCount && !result.upsertedCount) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
    throw error;
  }
  return readTaxIssuers(db);
}

/** The branch whose till printed the bill: the staff member who dispatched it, else the branch the order was routed to. */
export async function issuingBranch(db: Db, order: Document): Promise<string | null> {
  const dispatch = (Array.isArray(order.statusHistory) ? order.statusHistory as Document[] : []).filter(entry => entry?.status === 'dispatched').at(-1);
  if (dispatch?.actorId instanceof ObjectId) {
    const staff = await db.collection('users').findOne({ _id: dispatch.actorId }, { ...query, projection: { branchId: 1 } });
    if (typeof staff?.branchId === 'string') return staff.branchId;
  }
  const routed = order.branchRouting?.branchId ?? order.deliveryAssignment?.branchId;
  return typeof routed === 'string' ? routed : null;
}

const cleanIssuer = (value: TaxIssuer): TaxIssuer => ({ legalName: value.legalName, address: value.address, trn: value.trn });

/** Builds the receipt for an order the caller is already allowed to read (the filter carries ownership). */
export async function vatReceipt(db: Db, filter: Filter<Document>): Promise<VatReceipt> {
  const order = await db.collection('orders').findOne({ ...filter, schemaVersion: 2 }, query);
  if (!order) throw new HttpError(404, 'NOT_FOUND');
  // Only a dispatched order has a till bill to cite. Cancelled and refunded orders never get a receipt.
  if (order.status !== 'dispatched' || typeof order.billno !== 'string' || !order.billno) throw new HttpError(409, 'RECEIPT_NOT_READY');
  // What was supplied: the till bill cited here lists no more than that.
  const totals = effectiveOrder(order).totals as Document | undefined;
  if (!totals || !Array.isArray(totals.lines) || !['inclusive', 'exclusive'].includes(totals.vatMode)) throw new HttpError(503, 'SERVICE_UNAVAILABLE');

  const receipts = db.collection<Document & { _id: ObjectId }>('vat_receipts');
  let frozen = await receipts.findOne({ _id: order._id }, query);
  if (!frozen) {
    const issuers = await readTaxIssuers(db), branchId = await issuingBranch(db, order);
    const issuer = issuers.branches.find(branch => branch.branchId === branchId) ?? issuers.defaultIssuer;
    // Never borrow another business's registration: without details for this order's issuer there is no receipt yet.
    if (!issuer) throw new HttpError(409, 'RECEIPT_DETAILS_MISSING');
    try { await receipts.insertOne({ _id: order._id, orderId: order.orderId, issuer: cleanIssuer(issuer), branchId, frozenAt: new Date() }); }
    catch (error) { if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error; }
    frozen = await receipts.findOne({ _id: order._id }, query);
    if (!frozen) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
  }

  const lines = (totals.lines as Document[]).map(line => {
    const gross = Number(line.lineTotalMinor), tax = Number(line.taxMinor);
    if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(tax) || tax > gross) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
    // Inclusive: the line total already contains its VAT. Exclusive: the stored line total is net plus VAT as well.
    return { name: String(line.name), quantity: Number(line.quantity), taxRateBps: Number(line.taxRateBps) || 0, netMinor: gross - tax, taxMinor: tax, grossMinor: gross,
      // Copied only where the order stored them; never derived.
      ...(Number.isSafeInteger(line.unitPriceMinor) ? { unitPriceMinor: Number(line.unitPriceMinor) } : {}),
      ...(Number.isSafeInteger(line.discountMinor) ? { discountMinor: Number(line.discountMinor) } : {}) };
  });
  const sum = (field: 'netMinor' | 'taxMinor' | 'grossMinor') => lines.reduce((total, line) => total + line[field], 0);
  const deliveryFeeMinor = Number(totals.deliveryFeeMinor) || 0, totalMinor = Number(totals.totalMinor);
  // The receipt must add up to what was charged; a mismatch is a data fault, never something to paper over.
  if (sum('taxMinor') !== Number(totals.taxMinor) || sum('grossMinor') + deliveryFeeMinor !== totalMinor) throw new HttpError(503, 'SERVICE_UNAVAILABLE');
  const customer = order.customer as Document | undefined, wholesale = order.wholesale as Document | undefined;
  const address = [customer?.flatno, customer?.buildingname, customer?.address, customer?.city, customer?.emirate].filter(part => typeof part === 'string' && part.trim()).join(', ');
  const placed = order.createdAt instanceof Date ? order.createdAt : null;
  const dispatched = (Array.isArray(order.statusHistory) ? order.statusHistory as Document[] : []).filter(entry => entry?.status === 'dispatched' && entry.at instanceof Date).at(-1)?.at as Date | undefined;
  // Money received before dispatch (online card payment) makes that the earlier date of supply.
  const paidAt = order.payment?.paidAt instanceof Date && dispatched && order.payment.paidAt < dispatched ? order.payment.paidAt as Date : null;
  const discountMinor = lines.every(line => line.discountMinor !== undefined) ? lines.reduce((total, line) => total + line.discountMinor!, 0) : undefined;
  return vatReceiptSchema.parse({
    orderId: String(order.orderId), placedAt: placed?.toISOString() ?? null, dispatchedAt: dispatched?.toISOString() ?? null,
    ...(paidAt ? { suppliedAt: paidAt.toISOString() } : {}), ...(discountMinor === undefined ? {} : { discountMinor }),
    taxInvoiceNumber: order.billno, issuer: frozen.issuer,
    customer: { name: typeof customer?.name === 'string' ? customer.name : '', address,
      ...(typeof wholesale?.businessName === 'string' && wholesale.businessName ? { businessName: wholesale.businessName } : {}),
      ...(typeof wholesale?.taxRegistrationNumber === 'string' && wholesale.taxRegistrationNumber ? { trn: wholesale.taxRegistrationNumber } : {}) },
    vatMode: totals.vatMode, paymentMethod: ['cash', 'card', 'stripe'].includes(customer?.payment) ? customer!.payment : null,
    lines, netMinor: sum('netMinor'), taxMinor: sum('taxMinor'), deliveryFeeMinor, totalMinor, currency: 'AED',
  });
}

/** The web rejects fields it does not know, and web and API deploy separately on merge. So the invoice fields go only to a web
 *  that says it reads them; an older one keeps getting the shape it knows. */
export function receiptForClient(receipt: VatReceipt, version: string | undefined): VatReceipt {
  if (version === '2') return receipt;
  const { suppliedAt: _supplied, discountMinor: _discount, lines, ...rest } = receipt; void _supplied; void _discount;
  return { ...rest, lines: lines.map(({ unitPriceMinor: _unit, discountMinor: _line, ...line }) => { void _unit; void _line; return line; }) };
}

/** Guests have no account, so the order email links to the receipt with a keyed token. It reveals nothing about the order and
 *  cannot be guessed or altered; it is derived from the order id, so nothing extra is stored. */
function receiptKey() {
  const secret = process.env.CUSTOMER_AUTH_SECRET;
  if (!secret || secret.length < 32) return null;
  return secret;
}
export function receiptToken(orderObjectId: string): string | null {
  const key = receiptKey();
  if (!key || !/^[a-f0-9]{24}$/.test(orderObjectId)) return null;
  return orderObjectId + '.' + createHmac('sha256', key).update('vat-receipt:' + orderObjectId).digest('base64url');
}
export function receiptTokenOrder(token: string): ObjectId | null {
  const match = /^([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/.exec(token);
  const expected = match ? receiptToken(match[1]!) : null;
  if (!match || !expected) return null;
  const given = Buffer.from(token), wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted) ? new ObjectId(match[1]) : null;
}
