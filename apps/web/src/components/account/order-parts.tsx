'use client';
import { useState } from 'react';
import { useAccountCopy } from '../account-locale';
import { Button } from '../ui/button';
import { ProductImage } from '../product-image';
import Link from '../app-link';
import { ArrowPathIcon, CheckCircleIcon, ClockIcon, ExclamationTriangleIcon, XMarkIcon } from '../storefront-icons';
import { checkAdditions } from '../../app/(storefront)/cart/actions';
import { storedCart, saveCart } from '../../lib/catalog/browser-cart';
import { orderState, type AccountOrder } from '../../lib/account/orders';
import { track } from '../../lib/analytics/client';

export function OrderStatusBadge({ order }: { order: AccountOrder }) {
  const { a } = useAccountCopy();
  const state = orderState(order);
  const Icon = state.tone === 'done' ? CheckCircleIcon : state.tone === 'stopped' ? XMarkIcon : state.tone === 'attention' ? ExclamationTriangleIcon : ClockIcon;
  return <span className="order-status" data-tone={state.tone}><Icon aria-hidden="true" weight="fill" />{a(state.label)}</span>;
}

export function OrderThumb({ id, products, cloudName, size = 56 }: { id: string; products: Map<string, { image: string }>; cloudName?: string | undefined; size?: number }) {
  const { locale } = useAccountCopy();
  return <span className="order-thumb" style={{ inlineSize: size, blockSize: size }} aria-hidden="true">
    <ProductImage locale={locale} cloudName={cloudName} src={products.get(id)?.image ?? '/product-placeholder.svg'} alt="" width={size} height={size} sizes={size + 'px'} />
  </span>;
}

/** Adds what is still available to the cart. Quantities are checked against live stock; checkout recalculates every price. */
export function BuyAgain({ order }: { order: AccountOrder }) {
  const { a, locale } = useAccountCopy(), ar = locale === 'ar';
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [added, setAdded] = useState(false);
  async function add() {
    setBusy(true); setAdded(false); setMessage('');
    try {
      const before = storedCart();
      const wanted = order.totals.lines.slice(0, 30).map(item => ({ id: item.productId, name: item.name, quantity: (before.find(line => line.id === item.productId)?.quantity ?? 0) + item.quantity }));
      const { error, available } = await checkAdditions(wanted.map(({ id, quantity }) => ({ id, quantity })));
      if (error) { setMessage(error); return; }
      if (JSON.stringify(before) !== JSON.stringify(storedCart())) { setMessage(a('Your cart changed. Please try again.')); return; }
      const found = wanted.filter((_, index) => available[index]), missing = wanted.filter((_, index) => !available[index]);
      if (!found.length) { setMessage(a('None of these products are available right now.')); return; }
      saveCart([...before.filter(line => !found.some(item => item.id === line.id)), ...found.map(({ id, quantity }) => ({ id, quantity }))]);
      for (const item of found) track('product_added_to_cart', { quantity: item.quantity - (before.find(line => line.id === item.id)?.quantity ?? 0) });
      setAdded(true);
      const names = missing.map(item => item.name).join(ar ? '، ' : ', ');
      setMessage(!missing.length ? a('Added to your cart.') : ar ? `أُضيفت المنتجات المتوفرة إلى سلتك. غير متوفر الآن: ${names}.` : `Available products added to your cart. Not available now: ${names}.`);
    } catch { setMessage(a('Unable to add these items. Please try again.')); }
    finally { setBusy(false); }
  }
  return <div className="order-reorder">
    <Button variant="outline" size="default" type="button" disabled={busy} aria-busy={busy} onClick={() => void add()}>{busy ? <><span className="checkout-loader" aria-hidden="true" />{a('Checking stock…')}</> : <><ArrowPathIcon aria-hidden="true" />{a('Buy again')}</>}</Button>
    <p role="status" className="order-reorder-message" data-tone={added ? 'success' : undefined}>{message}{added ? <> <Link href="/cart">{a('View cart')}</Link></> : null}</p>
  </div>;
}
