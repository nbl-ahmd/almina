'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from './app-link';
import { ChevronRightIcon, ShoppingCartIcon, XMarkIcon } from './storefront-icons';
import { CurrencyAmount } from './currency-amount';
import { ProductImage } from './product-image';
import { storedCart } from '../lib/catalog/browser-cart';
import { itemCountText, type Locale } from '../lib/i18n';
import { bump } from '../lib/ui/celebration';

type Row = { id: string; name: string; href: string; price: number; formerPrice?: number | null; image: string };
const memory = 'almina.cart-card.v1';
const shownRows = 3;
/** The newest lines first: what a shopper just added is what they want to confirm. */
function latest(count: number) {
  if (!count) return [];
  try { return storedCart().slice().reverse(); } catch { return []; }
}
const desktopQuery = '(min-width: 900px)';
function watchDesktop(change: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}
/** Roomy screens start open; narrower ones start as the tab, so the card never covers products unasked. */
function startsOpen() {
  try { const saved = sessionStorage.getItem(memory); if (saved) return saved === 'open'; } catch { /* Preference only. */ }
  return window.matchMedia('(min-width: 1280px)').matches;
}

/** Desktop's counterpart of the phone basket bar: a card that slides in from the right, does not block the page, and folds
 *  into a small tab. It lists current names and unit prices read from the server; totals stay with the cart, which
 *  validates them. */
export function CartCard({ count, locale = 'en', cloudName }: { count: number; locale?: Locale; cloudName?: string | undefined }) {
  const ar = locale === 'ar';
  const wide = useSyncExternalStore(watchDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
  // This only mounts in the browser, once the cart is known to hold something.
  const [open, setOpen] = useState(startsOpen);
  const [rows, setRows] = useState<Row[]>([]);
  const lines = useMemo(() => latest(count), [count]);
  const tab = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const previous = useRef(count);

  useEffect(() => {
    if (count > previous.current) bump(tab.current, 1.06);
    previous.current = count;
  }, [count]);
  const wanted = lines.slice(0, shownRows).map(line => line.id).join(',');
  useEffect(() => {
    if (!wide || !open || !wanted) return;
    const controller = new AbortController();
    void fetch('/api/saved-products', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify({ ids: wanted.split(',') }) })
      .then(response => response.ok ? response.json() : null).then(value => { if (value?.items) setRows(value.items as Row[]); })
      .catch(() => { /* The count and the link to the cart still work. */ });
    return () => controller.abort();
  }, [wide, open, wanted]);

  function choose(next: boolean) {
    setOpen(next);
    try { sessionStorage.setItem(memory, next ? 'open' : 'min'); } catch { /* Preference only. */ }
    // Focus follows the control that replaces the one just pressed.
    requestAnimationFrame(() => (next ? card.current?.querySelector<HTMLElement>('button') : tab.current)?.focus({ preventScroll: true }));
  }
  const listed = lines.slice(0, shownRows).flatMap(line => { const row = rows.find(item => item.id === line.id); return row ? [{ ...row, quantity: line.quantity }] : []; });
  const more = lines.length - Math.min(lines.length, shownRows);
  const title = ar ? 'سلتك' : 'Your cart';

  return <div className="qc-cart-dock" data-open={open}>
    <button type="button" ref={tab} className="qc-cart-tab" aria-expanded={open} onClick={() => choose(true)} aria-label={`${title}: ${itemCountText(locale, count)}`}>
      <ShoppingCartIcon aria-hidden="true" /><span key={count} className="qc-cart-tab-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>
    </button>
    <aside ref={card} className="qc-cart-card" aria-label={title}>
      <header>
        <div><strong>{title}</strong><span aria-live="polite">{itemCountText(locale, count)}</span></div>
        <button type="button" onClick={() => choose(false)} aria-label={ar ? 'تصغير السلة' : 'Minimise cart'}><XMarkIcon aria-hidden="true" /></button>
      </header>
      {listed.length ? <ul>{listed.map(row => <li key={`${row.id}:${row.quantity}`}>
        <span className="qc-cart-card-photo">{row.image && row.image !== '/product-placeholder.svg' ? <ProductImage cloudName={cloudName} locale={locale} src={row.image} alt="" width={88} height={88} sizes="44px" /> : <ShoppingCartIcon aria-hidden="true" />}</span>
        <Link href={row.href}>{row.name}</Link>
        <small>{row.quantity} × <CurrencyAmount value={row.price} locale={locale} />{row.formerPrice ? <> <del><CurrencyAmount value={row.formerPrice} locale={locale} /></del></> : null}</small>
      </li>)}</ul> : null}
      {more > 0 ? <p>{ar ? `منتجات أخرى في السلة: ${more}` : `+ ${more} more in your cart`}</p> : null}
      <Link href="/cart" className="qc-cart-card-action">{ar ? 'عرض السلة' : 'View cart'}<ChevronRightIcon className="rtl:rotate-180" aria-hidden="true" /></Link>
    </aside>
  </div>;
}
