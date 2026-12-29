"use client";
import { CartCoupon } from './cart-coupon';
import { onlyOffers } from '../lib/checkout/coupon';
import { DeliveryProgress } from './delivery-progress';
import { DeliveryRow } from './delivery-row';
import { ReminderSignup } from './customer-reminders';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from './app-link';
import { ProductImage } from './product-image';
import { CurrencyAmount } from './currency-amount';
import { recordCommerceEvent } from '../lib/telemetry/browser';
import { track } from '../lib/analytics/client';
import { loadCart, checkAddition } from '../app/(storefront)/cart/actions';
import { money, type CartLine } from '../lib/catalog/model';
import { Icon } from './storefront-icon';
import { ChevronRightIcon, ShoppingBagIcon, TrashIcon } from './storefront-icons';
import { OrderProgress } from './order-progress';
import { PharmacyHelp } from './pharmacy-contact';
import { Art } from './storefront-art';
import { storedCart, saveCart } from '../lib/catalog/browser-cart';
import { writeCartCookie } from '../lib/catalog/cart-cookie';
import { t, tf, itemCountText, type Locale } from '../lib/i18n';
import CheckoutLink from './checkout-link';
import { minimumShortfall } from '../lib/catalog/cart-minimum';
import { notify } from '../lib/ui/notify';
import { savingPercent } from '../lib/catalog/saving-percent';
import { CartSkeleton, EmptyCart } from './purchase-states';

type Items = Awaited<ReturnType<typeof loadCart>>['items'];
export function CartView({ checkout = false, recommendations, cloudName, locale = 'en', initialLines, initialItems, minimumOrder }: { checkout?: boolean; minimumOrder?: number | undefined; recommendations?: ReactNode; cloudName?: string | undefined; locale?: Locale; initialLines?: CartLine[]; initialItems?: Items }) {
  const [lines, setLines] = useState<CartLine[]>(initialLines ?? []);
  const [items, setItems] = useState<Items>(initialItems ?? []);
  const [ready, setReady] = useState(initialItems !== undefined);
  // The server's cookie render; cleared by "Try again" so a retry always reads from the server.
  const serverLines = useRef(initialLines);
  const [error, setError] = useState('');
  /** Lines being checked or saved; the rest of the cart stays usable. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const working = (id: string, active: boolean) => setBusy(current => { const next = new Set(current); if (active) next.add(id); else next.delete(id); return next; });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const next = storedCart();
        // The server already rendered these exact lines from the cookie copy: keep them and skip a second read.
        // Only an effect's first read may reuse the server render (StrictMode re-runs effects); cart events always read again.
        const painted = current === 1 ? serverLines.current : undefined;
        if (painted && JSON.stringify(next) === JSON.stringify(painted)) { setReady(true); return; }
        // Older carts predate the cookie (or it went stale): rewrite it so the next visit renders on the server.
        try { writeCartCookie(next); } catch { /* Best effort. */ }
        const result = await loadCart(next);
        if (!active || current !== revision) return;
        setLines(next); setItems(result.items); setError(result.error ?? ''); setReady(true);
      } catch { if (active) { setError(t(locale, 'cartReadError')); setReady(true); } }
    }
    void refresh();
    window.addEventListener('storage', refresh); window.addEventListener('almina-cart-change', refresh);
    return () => { active = false; window.removeEventListener('storage', refresh); window.removeEventListener('almina-cart-change', refresh); };
  }, [retry, locale]);
  async function change(id: string, quantity: number) {
    working(id, true); setError('');
    try {
      const before = storedCart().find(line => line.id === id)?.quantity ?? 0;
      // Only a larger quantity needs stock. A smaller one is always allowed, even when it is still above what is left.
      if (quantity > before) {
        const message = await checkAddition(id, quantity);
        if (message) { void notify(message); return; }
      }
      // Another line may have changed meanwhile; only a change to this same line (another tab) stops the update.
      const latest = storedCart();
      if ((latest.find(line => line.id === id)?.quantity ?? 0) !== before) { void notify(t(locale, 'cartChanged')); return; }
      saveCart(latest.map(line => line.id === id ? { id, quantity } : line));
      setItems(current => current.map(item => item.id === id ? { ...item, quantity, available: item.stock >= quantity } : item));
      recordCommerceEvent('cart_updated');
      if (quantity > before) track('product_added_to_cart', { quantity: quantity - before });
      else if (quantity < before) track('product_removed_from_cart', { quantity: before - quantity });
    } catch { void notify(t(locale, 'cartSaveError')); }
    finally { working(id, false); }
  }
  /** Removing is immediate and can be undone, so it never asks "are you sure". */
  function remove(item: Items[number]) {
    try {
      const before = storedCart(), index = before.findIndex(line => line.id === item.id), removed = before[index];
      if (!removed) return;
      saveCart(before.filter(line => line.id !== item.id));
      setItems(current => current.filter(row => row.id !== item.id)); setLines(current => current.filter(line => line.id !== item.id));
      recordCommerceEvent('cart_updated');
      track('product_removed_from_cart', { quantity: removed.quantity });
      heading.current?.focus({ preventScroll: true });
      void notify(tf(locale, 'cartRemoved', { name: item.name }), 'success', { label: t(locale, 'cartUndo'), onClick: () => {
        try {
          const now = storedCart();
          if (now.some(line => line.id === removed.id)) return;
          saveCart([...now.slice(0, index), removed, ...now.slice(index)]);
          recordCommerceEvent('cart_updated');
          track('product_added_to_cart', { quantity: removed.quantity });
        } catch { void notify(t(locale, 'cartSaveError')); }
      } });
    } catch { void notify(t(locale, 'cartSaveError')); }
  }
  const heading = useRef<HTMLHeadingElement>(null);
  // Catalogue savings (former price minus sale price) for display; checkout confirms the actual amounts.
  const savings = items.reduce((sum, item) => sum + (item.formerPrice !== null && item.price !== null ? (item.formerPrice - item.price) * item.quantity : 0), 0);
  const itemsTotal = items.length && items.every(item => item.price !== null) ? items.reduce((sum, item) => sum + (item.price ?? 0) * item.quantity, 0) : null;
  // The shop's published minimum (AED). Checkout would refuse a smaller basket, so say so here and keep the button from leading to a dead end.
  const shortBy = minimumShortfall(itemsTotal, minimumOrder);
  /** Keeps "AED 10.00" on one line. */
  const unbroken = (amount: string) => amount.replaceAll(' ', '\u00a0');
  // Shown in the summary on a computer and above the checkout button on a phone (the styles show only one of them).
  const minimumProgress = shortBy > 0 && itemsTotal !== null ? <OrderProgress tone="minimum" value={Math.round(itemsTotal * 100)} max={Math.round(minimumOrder! * 100)} label={t(locale, 'cartMinimumProgress')} icon={<ShoppingBagIcon aria-hidden="true" />}>{tf(locale, 'cartMinimumOrder', { minimum: unbroken(money(minimumOrder!, locale)), short: unbroken(money(shortBy, locale)) })}</OrderProgress> : null;
  // Checkout would also refuse a line that has sold out or has too few left; each such line shows its own one-tap fix.
  const problems = items.filter(item => !item.available);
  const blocked = shortBy > 0 || problems.length > 0;
  const blockCheckout = (event: { preventDefault(): void }) => {
    if (!blocked) return;
    event.preventDefault();
    const fix = problems.length ? document.querySelector<HTMLElement>('.cart-fix') : null;
    if (fix) { fix.scrollIntoView({ block: 'center', behavior: 'instant' }); fix.focus({ preventScroll: true }); }
  };
  // Once per visit to the cart page, with the basket's size and value (value only when every price is known).
  const viewed = useRef(false);
  useEffect(() => {
    if (checkout || !ready || !items.length || viewed.current) return;
    viewed.current = true;
    track('cart_viewed', { item_count: items.reduce((sum, item) => sum + item.quantity, 0), ...(itemsTotal !== null ? { value_aed: itemsTotal } : {}) });
  }, [checkout, ready, items, itemsTotal]);
  if (!ready) return <CartSkeleton locale={locale} title={!checkout} />;
  return <div className="purchase-body">{!checkout && !items.length ? <h1 ref={heading} tabIndex={-1} className="sr-only">{t(locale, 'cartPageTitle')}</h1> : null}{error ? <div className="notice error-notice"><p role="alert">{error}</p><p>{t(locale, 'cartSavedNotRemoved')}</p><button type="button" className="button-secondary" onClick={() => { serverLines.current = undefined; setReady(false); setRetry(value => value + 1); }}>{t(locale, 'cartTryAgain')}</button></div> : null}
    {!lines.length && !error ? <><EmptyCart locale={locale} />{recommendations}</> : items.length ? <>
      {!checkout ? <div className="cart-active-heading"><Link href="/products" className="qc-back" aria-label={t(locale, 'cartContinueShopping')}><Icon name="back" /></Link><div className="cart-title-count"><h1 ref={heading} tabIndex={-1} className="outline-none">{t(locale, 'cartPageTitle')}</h1><span>{itemCountText(locale, items.length, 'product')}</span></div><Link href="/products" className="qc-add-items"><Icon name="plus" />{locale === 'ar' ? 'أضف منتجات' : 'Add items'}</Link></div> : null}
      {!checkout ? <DeliveryRow locale={locale} /> : null}<div className="cart-layout grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] lg:gap-8"><div className="cart-left min-w-0"><h2 className="sr-only">{t(locale, 'cartYourItems')}</h2><div className="pf-card py-1"><ul className="cart-items pf-lines m-0 list-none">
      {items.map(item => { const lineTotal = item.price === null ? null : item.price * item.quantity; const pending = busy.has(item.id), limit = Math.min(item.stock, 999); return <li className="cart-item pf-line" key={item.id} aria-busy={pending || undefined}>
        <Link className="pf-thumb row-span-2" href={item.href} tabIndex={-1} aria-hidden="true"><ProductImage locale={locale} cloudName={cloudName} className="size-full object-contain p-1.5" src={item.image} alt="" width={90} height={90} sizes="(max-width: 899px) 64px, 88px" /></Link>
        <div className="min-w-0"><Link className="pf-line-name inline-flex min-h-11 items-start" href={item.href}>{item.name}</Link>{item.variantLabel ? <p className="pf-muted">{item.variantLabel}</p> : null}{!item.available ? <div className="cart-problem"><p className="cart-availability pf-muted text-error" role="status">{item.stock > 0 ? tf(locale, 'cartOnlyLeft', { count: item.stock }) : t(locale, 'cartSoldOut')}</p>{!checkout ? <button type="button" className="cart-fix" disabled={pending} onClick={() => item.stock > 0 ? change(item.id, limit) : remove(item)}>{item.stock > 0 ? tf(locale, 'cartChangeTo', { count: limit }) : t(locale, 'cartRemoveItem')}</button> : null}</div> : null}</div>
        <p className="pf-line-total m-0">{lineTotal === null ? t(locale, 'cartUnavailable') : <CurrencyAmount value={lineTotal} locale={locale} />}{item.formerPrice !== null && item.price !== null ? <><del className="pf-line-former"><CurrencyAmount value={item.formerPrice * item.quantity} locale={locale} /></del>{savingPercent(item.formerPrice, item.price) > 0 && <span className="save-sticker cart-line-save">{locale === 'ar' ? 'وفّر ' : 'Save '}{savingPercent(item.formerPrice, item.price)}{locale === 'ar' ? '٪' : '%'}</span>}</> : null}</p>
        {!checkout ? <div className="cart-item-actions col-start-2 -col-end-1 flex flex-wrap items-center justify-between gap-2">
          <div className="quantity-control"><button className="size-11 rounded-none bg-transparent" type="button" aria-label={tf(locale, 'cartDecreaseAria', { name: item.name })} disabled={pending || item.quantity <= 1} onClick={() => change(item.id, item.quantity - 1)}><Icon name="minus" /></button><output className="quantity min-w-8 text-sm font-semibold" aria-label={tf(locale, 'cartQuantityAria', { name: item.name, count: item.quantity })}>{pending ? <span className="checkout-loader" aria-hidden="true" /> : <span key={item.quantity}>{item.quantity}</span>}</output><button className="size-11 rounded-none bg-transparent" type="button" aria-label={tf(locale, 'cartIncreaseAria', { name: item.name })} disabled={pending || item.quantity >= limit} onClick={() => change(item.id, item.quantity + 1)}><Icon name="plus" /></button></div>
          {item.quantity > 1 ? <p className="cart-unit-price pf-muted m-0">{item.price === null ? t(locale, 'cartUnavailable') : <CurrencyAmount value={item.price} locale={locale} />}{' '}<span>{t(locale, 'cartPerItem')}</span></p> : null}
          <button type="button" className="remove-button" aria-label={tf(locale, 'cartRemoveAria', { name: item.name })} disabled={pending} onClick={() => remove(item)}><TrashIcon aria-hidden="true" /></button>
        </div> : <p className="cart-item-actions pf-muted col-start-2 -col-end-1 m-0">{tf(locale, 'cartCheckoutLine', { price: item.price === null ? t(locale, 'cartUnavailable') : money(item.price), quantity: item.quantity })}</p>}
      </li>; })}
      </ul></div>{minimumProgress ? null : <DeliveryProgress locale={locale} lines={lines} />}</div>
      <aside className="cart-summary pf-card min-w-0 md:sticky md:top-6"><h2 className="pf-card-title">{t(locale, 'cartOrderSummary')}</h2>{savings > 0.004 ? <p className="savings-strip"><Art name="savings" size={44} /><span>{locale === 'ar' ? <>توفّر <CurrencyAmount value={savings} locale={locale} /> في هذا الطلب</> : <>You save <CurrencyAmount value={savings} locale={locale} /> on this order</>}</span></p> : null}
        <dl className="pf-bill"><dt>{locale === 'ar' ? 'إجمالي المنتجات' : 'Item total'} <span className="pf-muted">· {itemCountText(locale, items.reduce((sum, item) => sum + item.quantity, 0), 'item')}</span></dt><dd>{itemsTotal === null ? t(locale, 'cartAtCheckout') : <CurrencyAmount value={itemsTotal} locale={locale} />}</dd><dt>{t(locale, 'cartDeliveryRow')}</dt><dd>{t(locale, 'cartAtCheckout')}</dd><dt>{t(locale, 'cartVatRow')}</dt><dd>{t(locale, 'cartAtCheckout')}</dd></dl>
        {!checkout && !error && <CartCoupon lines={lines} locale={locale} saleOnly={onlyOffers(items)} />}<p className="pf-muted flex items-start gap-2"><Icon name="check" /><span>{t(locale, 'cartSummaryNote')}</span></p>
        {minimumProgress}{!checkout && problems.length ? <p className="cart-blocked" role="status">{t(locale, problems.length === 1 ? 'cartFixOne' : 'cartFixMany')}</p> : null}{!checkout ? <><CheckoutLink aria-disabled={blocked || undefined} onClick={blockCheckout} className={`checkout-link ${blocked ? 'opacity-50 ' : ''}inline-flex min-h-12 w-full items-center justify-center gap-2 px-4 text-sm font-semibold text-white`}>{t(locale, 'cartProceed')} <Icon name="arrow" /></CheckoutLink><Link className="cart-continue flex min-h-11 items-center justify-center text-xs" href="/products">{t(locale, 'cartContinueShopping')}</Link><div className="cart-mobile-bar mobile-action-bar md:hidden">{minimumProgress}<CheckoutLink aria-disabled={blocked || undefined} onClick={blockCheckout} className={`checkout-link pay-button${blocked ? ' opacity-50' : ''}`} aria-label={t(locale, 'cartProceed')}><span className="pay-button-total" aria-hidden="true"><strong>{itemsTotal === null ? '—' : <CurrencyAmount value={itemsTotal} locale={locale} />}</strong><small>{locale === 'ar' ? 'إجمالي المنتجات' : 'Item total'}</small></span><span className="pay-button-label">{t(locale, 'cartProceed')}<ChevronRightIcon className="pay-chevron rtl:rotate-180" aria-hidden="true" /></span></CheckoutLink></div></> : <Link className="button button-secondary mt-3 w-full" href="/cart">{t(locale, 'cartEditCart')}</Link>}
</aside><div className="cart-after"><PharmacyHelp locale={locale} title={t(locale, 'cartHelpTitle')} body={t(locale, 'cartHelpBody')} />{!checkout && items.every(item => item.reminderEligible) ? <ReminderSignup locale={locale} items={lines} /> : null}{recommendations}</div></div></> : null}</div>;
}
