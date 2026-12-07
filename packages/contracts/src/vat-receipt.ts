import { z } from 'zod';

/** Who sells under which VAT registration. Each branch's till issues the legal tax invoice (the POS bill entered at
 *  dispatch); the website's VAT receipt names that branch and cites the bill number. No TRN is ever hard-coded. */
export const trnSchema = z.string().trim().regex(/^\d{15}$/, 'A TRN has exactly 15 digits.');
export const taxIssuerSchema = z.object({
  legalName: z.string().trim().min(2).max(200),
  address: z.string().trim().min(5).max(500),
  trn: trnSchema,
}).strict();
export type TaxIssuer = z.infer<typeof taxIssuerSchema>;
export const taxIssuersSchema = z.object({
  revision: z.number().int().nonnegative(),
  /** Used when the dispatching branch has no details of its own, or an order belongs to no branch. */
  defaultIssuer: taxIssuerSchema.nullable(),
  branches: z.array(taxIssuerSchema.extend({ branchId: z.uuid() })).max(20),
}).strict().superRefine((value, context) => {
  if (new Set(value.branches.map(branch => branch.branchId)).size !== value.branches.length) context.addIssue({ code: 'custom', message: 'Each branch can have one set of VAT details.' });
});
export type TaxIssuers = z.infer<typeof taxIssuersSchema>;

const minor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const vatReceiptSchema = z.object({
  orderId: z.string(),
  placedAt: z.iso.datetime().nullable(),
  dispatchedAt: z.iso.datetime().nullable(),
  /** The branch POS bill number entered at dispatch: the legal tax invoice this receipt refers to. */
  taxInvoiceNumber: z.string(),
  issuer: taxIssuerSchema,
  customer: z.object({ name: z.string(), address: z.string(), businessName: z.string().optional(), trn: z.string().optional() }).strict(),
  vatMode: z.enum(['inclusive', 'exclusive']),
  paymentMethod: z.enum(['cash', 'card', 'stripe']).nullable(),
  lines: z.array(z.object({ name: z.string(), quantity: z.number().int().positive(), taxRateBps: z.number().int().nonnegative(),
    netMinor: minor, taxMinor: minor, grossMinor: minor }).strict()),
  netMinor: minor, taxMinor: minor, deliveryFeeMinor: minor, totalMinor: minor,
  currency: z.literal('AED'),
}).strict();
export type VatReceipt = z.infer<typeof vatReceiptSchema>;
