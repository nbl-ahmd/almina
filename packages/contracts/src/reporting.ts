import { z } from 'zod';
const count = z.number().int().nonnegative();
const money = count.max(Number.MAX_SAFE_INTEGER);
const summary = z.object({orders:count,revenueMinor:money,averageOrderMinor:money,completed:count,cancelled:count});
const sourceTotals = z.object({orders:count,revenueMinor:money,dispatchedOrders:count,dispatchedRevenueMinor:money,cancelledOrders:count});
export const orderSourcesSchema = z.object({
  rows:z.array(sourceTotals.extend({source:z.string().nullable(),medium:z.string().nullable(),campaign:z.string().nullable(),referral:z.boolean()})).max(50),
  /** Recorded sources beyond the listed rows, combined. */
  other:sourceTotals.extend({sources:count}),
  /** Orders with no recorded source: direct visits, no permission, or placed before recording began. */
  unrecorded:sourceTotals,
});
export type OrderSources = z.infer<typeof orderSourcesSchema>;
export const orderCostInputSchema = z.object({orderId:z.string().regex(/^[a-f0-9]{24}$/i),expectedRevision:count,
  productCostMinor:money,fulfilmentCostMinor:money,feesMinor:money}).strict();
export const orderCostViewSchema = z.object({orderId:z.string(),revision:count,recorded:z.boolean(),productCostMinor:money.nullable(),fulfilmentCostMinor:money.nullable(),feesMinor:money.nullable()});
export const growthMetricsResponseSchema = z.object({days:count,from:z.string(),to:z.string(),current:summary,previous:summary,
  daily:z.array(z.object({date:z.string(),orders:count,revenueMinor:money})),
  topProducts:z.array(z.object({productId:z.string(),name:z.string(),quantity:count,revenueMinor:money})),
  cohorts:z.array(z.object({month:z.string(),customers:count,repeatCustomers:count,repeatOrders:count})),
  economics:z.object({dispatchedOrders:count,costedOrders:count,taxUnknownOrders:count,netSalesMinor:money,recordedCostsMinor:money,contributionMinor:z.number().int().nullable()}),
  activity:z.array(z.object({event:z.string(),count})),campaigns:z.array(z.object({slug:z.string(),views:count,clicks:count})),
  // Optional so a newer admin screen still reads an older API.
  orderSources:orderSourcesSchema.optional(),
});
