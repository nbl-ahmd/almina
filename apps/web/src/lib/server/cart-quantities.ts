import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { locale as pathLocale } from 'next/root-params';
import { cartCookieName, decodeCartCookie } from '../catalog/cart-cookie';

/** Quantities from the cookie copy of the device cart, so product tiles render their "Add"/stepper state on the server
 *  (no swap and no layout shift after hydration). localStorage remains the source of truth once the page is live. */
export const cartQuantities = cache(async () => {
  // Cacheable public pages (locale in the path) are shared between visitors: never read the cart cookie there. Tiles render "Add" and
  // the browser swaps in the stepper for products already in the cart.
  if (await pathLocale()) return new Map<string, number>();
  const lines = decodeCartCookie((await cookies()).get(cartCookieName)?.value) ?? [];
  return new Map(lines.map(line => [line.id, line.quantity]));
});
