"use client";
import { shopText as u } from '../lib/i18n-storefront';
import type { Locale } from '../lib/i18n';
import { useState, useSyncExternalStore, type MouseEvent } from 'react';
import { storedCart } from '../lib/catalog/browser-cart';
import { Icon } from './storefront-icon';
import { Button } from './ui/button';
import Link from './app-link';
import { checkAddition } from '../app/(storefront)/cart/actions';
import { attributeCart } from '../lib/search/attribution';
import { track } from '../lib/analytics/client';
import type { ProductSignal } from '../lib/analytics/policy';
import { recordCommerceEvent } from '../lib/telemetry/browser';
import { flyToCart, haptic } from '../lib/ui/celebration';
import { notify } from '../lib/ui/notify';
import { CurrencyAmount } from './currency-amount';
/** `compact` is the product-tile control: a small "+" with the same accessible names and checks. */
function subscribeCart(callback: () => void) {
  window.addEventListener('almina-cart-change', callback); window.addEventListener('storage', callback);
  return () => { window.removeEventListener('almina-cart-change', callback); window.removeEventListener('storage', callback); };
}
/** Quantity of one product in the device cart, kept current across tiles, tabs and the cart page. */
function useLineQuantity(id: string, serverQuantity: number) {
  return useSyncExternalStore(subscribeCart, () => { try { return storedCart().find(line => line.id === id)?.quantity ?? 0; } catch { return 0; } }, () => serverQuantity);
}
export function AddToCart({ id, stock, quantityPicker = false, compact = false, initialInCart = 0, href = '/cart', name, unitPrice, locale = 'en', signal }: { signal?: ProductSignal | undefined; id: string; stock: number; quantityPicker?: boolean; compact?: boolean; initialInCart?: number; href?: string; name?: string; /** Shown on the button as price × quantity while the controls are docked. The server prices the order. */ unitPrice?: number; locale?: Locale }) {
  const [quantity, setQuantity] = useState(1);
  const inCart = useLineQuantity(id, initialInCart);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const ADDED = u(locale,"Added to cart."), added = message === ADDED;
  // Changing the quantity after adding means the shopper wants to add more, so the button goes back to "Add to cart".
  const changeQuantity = (next: (value: number) => number) => { setQuantity(next); setMessage(current => current === ADDED ? '' : current); };
  async function add(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    setPending(true); setMessage('');
    try {
      // Storage parsing/validation is needed only after an explicit cart interaction.
      const { saveCart, storedCart } = await import('../lib/catalog/browser-cart');
      const lines = storedCart();
      const previous = lines.find(line => line.id === id)?.quantity ?? 0;
      const error = await checkAddition(id, previous + quantity);
      if (error) { void notify(error); return; }
      // A different tab may have changed storage while the stock request was in flight.
      if (JSON.stringify(lines) !== JSON.stringify(storedCart())) { void notify(u(locale,"Your cart changed. Please try again.")); return; }
      saveCart([...lines.filter(line => line.id !== id), { id, quantity: previous + quantity }]);
      recordCommerceEvent('cart_updated');
      track('product_added_to_cart', { ...signal, quantity });
      attributeCart(id);
      flyToCart(button); haptic(8);
      setMessage(ADDED);
    } catch { void notify(u(locale,"Unable to save your cart in this browser.")); }
    finally { setPending(false); }
  }
  // A tile whose product is in the cart shows how many, and opens the product page, where the quantity is chosen.
  if (compact && !quantityPicker && stock > 0 && inCart > 0) {
    const ar = locale === 'ar', label = name ?? '';
    return <div className="cart-controls tile-controls"><div className="purchase-control-row">
      <Link className="tile-in-cart" href={href} aria-label={ar ? `${label}: ${inCart} في السلة. غيّر الكمية` : `${label}: ${inCart} in cart. Change quantity`}><span key={inCart} aria-hidden="true">{inCart}</span></Link>
    </div><p role="status" className="sr-only" aria-atomic="true">{message}</p></div>;
  }
  return <div className={`cart-controls ${quantityPicker ? 'purchase-controls' : ''} ${compact ? 'tile-controls' : ''}`}><div className="purchase-control-row flex min-w-0 flex-wrap items-center gap-3">{quantityPicker && stock > 0 ? <div className="purchase-quantity flex shrink-0 items-center [&_input]:w-9 [&_input]:min-w-0 [&_input]:appearance-none [&_input]:border-0 [&_input]:bg-transparent [&_input]:px-0 [&_input]:py-1 [&_input]:text-center [&_input::-webkit-inner-spin-button]:appearance-none [&_input::-webkit-outer-spin-button]:appearance-none"><label className="sr-only" htmlFor={`quantity-${id}`}>{u(locale,"Quantity")}</label><Button variant="ghost" size="icon" type="button" className="quantity-step size-11 min-w-11 rounded-none border-0 bg-transparent p-1.5 disabled:bg-transparent [&_.icon]:size-4" aria-label={u(locale,"Decrease purchase quantity")} disabled={pending || quantity <= 1} onClick={() => changeQuantity(value => Math.max(1, value - 1))}><Icon name="minus" /></Button><input id={`quantity-${id}`} type="number" inputMode="numeric" disabled={pending} min={1} max={Math.min(stock, 999)} value={quantity} onChange={event => changeQuantity(() => Math.max(1, Math.min(stock, 999, Number(event.target.value) || 1)))} /><Button variant="ghost" size="icon" type="button" className="quantity-step size-11 min-w-11 rounded-none border-0 bg-transparent p-1.5 disabled:bg-transparent [&_.icon]:size-4" aria-label={u(locale,"Increase purchase quantity")} disabled={pending || quantity >= Math.min(stock, 999)} onClick={() => changeQuantity(value => Math.min(stock, 999, value + 1))}><Icon name="plus" /></Button></div> : null}
    {added ? <Button asChild variant={quantityPicker ? "accent" : "outline"} className={`add-to-cart go-to-cart min-h-12 rounded-xl px-3 py-3 text-sm font-semibold ${quantityPicker ? 'min-w-[160px] flex-1' : 'min-w-11 w-full'}`}>
      <Link href="/cart" data-added="true" aria-label={name ? `${u(locale,"Go to cart")}: ${name}` : u(locale,"Go to cart")}><span className="add-done" aria-hidden="true"><Icon name="check" /></span><span className={quantityPicker ? "add-label" : "add-label sr-only md:not-sr-only"}>{u(locale,"Go to cart")}</span></Link>
    </Button> : <Button variant={quantityPicker ? "accent" : "outline"} className={`add-to-cart    min-h-12 rounded-xl px-3 py-3 text-sm font-semibold ${quantityPicker ? 'min-w-[160px] flex-1' : 'min-w-11 w-full'}`} type="button" aria-label={locale === 'ar' ? `${stock <= 0 ? u(locale,'Out of stock') : pending ? u(locale,'Adding…') : u(locale,'Add to cart')}${name ? ': '+name : ''}` : name ? stock <= 0 ? `Out of stock: ${name}` : pending ? `Adding… ${name}` : `Add to cart: ${name}` : stock <= 0 ? u(locale,"Out of stock") : pending ? u(locale,"Adding…") : u(locale,"Add to cart")} aria-busy={pending} data-added={message === u(locale,"Added to cart.")} disabled={pending || stock <= 0} onClick={add}>{stock <= 0 ? compact ? <><span className="add-unavailable" aria-hidden="true"><Icon name="bag" /></span><span className="add-label-compact" aria-hidden="true">{u(locale,"Out of stock")}</span></> : <><span className="add-unavailable" aria-hidden="true"><Icon name="bag" /></span><span className={quantityPicker ? "add-label" : "add-label sr-only md:not-sr-only"}>{u(locale,"Out of stock")}</span></> : pending ? <><span className="add-dots" aria-hidden="true"><i /><i /><i /></span><span className={quantityPicker ? "add-label" : compact ? "sr-only" : "add-label sr-only md:not-sr-only"}>{u(locale,"Adding…")}</span></> : <><span className="purchase-feedback inline-flex" aria-hidden="true">{message === u(locale,"Added to cart.") ? <Icon name="check" /> : <>{compact ? null : <span className="add-desktop hidden md:inline-flex"><Icon name="bag" /></span>}<span className={quantityPicker ? "add-mobile hidden" : compact ? "add-mobile inline-flex" : "add-mobile inline-flex md:hidden"}><Icon name="plus" /></span></>}</span>{compact ? <span className="add-label-compact" aria-hidden="true">{locale === 'ar' ? 'أضف' : 'Add'}</span> : <span className={quantityPicker ? "add-label" : "add-label sr-only md:not-sr-only"}>{u(locale,"Add to cart")}</span>}{unitPrice === undefined ? null : <span className="add-total" aria-hidden="true"><CurrencyAmount value={Math.round(unitPrice * 100) * quantity / 100} locale={locale} /></span>}</>}</Button>}</div><p role="status" className="sr-only" aria-atomic="true">{message}</p></div>;
}
