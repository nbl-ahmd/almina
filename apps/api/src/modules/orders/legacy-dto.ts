import { appliedCouponSchema } from '@almina/contracts';
import {paymentSummary} from './dto.js';
import type { Document } from 'mongodb';
import { historicalStatus } from './status.js';
import { effectiveOrder } from './effective.js';

// Compatibility view for existing staff screens. New lines always come from immutable snapshots.
export function legacyOrderDto(stored: Document): Document {
  const order = effectiveOrder(stored);
  const snapshotAvailable = order.schemaVersion === 2 && Array.isArray(order.lines);
  const cartItems = snapshotAvailable ? order.lines.map((line: Document) => ({ quantity: line.quantity, ...(line.variantLabel ? { variantLabel: line.variantLabel } : {}),
    _id: { _id: line.productId, product_id: line.sku, barcode: line.barcode, name: line.name,
      price: line.unitPriceMinor / 100, sale: line.salePriceMinor !== null,
      salePrice: line.salePriceMinor === null ? null : line.salePriceMinor / 100, category: { name: '' }, image: null },
    taxMinor: line.taxMinor, lineTotalMinor: line.lineTotalMinor,
  })) : (Array.isArray(order.cartItems) ? order.cartItems : []).map((item: Document) => ({ ...item,
    _id: item._id && typeof item._id.name === 'string' ? { ...item._id, category: item._id.category ?? { name: '' } } : {
      _id: item._id ?? null, name: 'Historical product unavailable', category: { name: '' }, price: null, salePrice: null, image: null,
    } }));
  // Campaign source is reported in aggregate only; individual staff order views do not carry it.
  const { statusHistory: _history, commerceMigration: _migration, marketingAttribution: _marketing, adjustment: _adjustment, ...view } = order;
  void _history; void _migration; void _marketing; void _adjustment;
  const coupon = appliedCouponSchema.safeParse(snapshotAvailable ? order.totals?.coupon : null);
  return { ...view, ...(coupon.success ? { couponCode: coupon.data.code, couponDiscountMinor: coupon.data.discountMinor } : {}), ...(order.payment?.provider==='stripe'?{payment:paymentSummary(order)}:{}), status: historicalStatus(order), snapshotAvailable, cartItems };
}
