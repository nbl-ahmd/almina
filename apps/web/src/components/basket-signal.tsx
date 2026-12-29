'use client';
import { useEffect } from 'react';
import { storedCart } from '../lib/catalog/browser-cart';
import { customerSessionEvent, renderedAsGuest } from '../lib/account/session-hint';

const sentKey = 'almina.basket-signal.sent', offKey = 'almina.basket-signal.off', settleMs = 20000, offMs = 30 * 60000;

/** Tells the server what a signed-in shopper's basket holds a little after it stops changing, so a shopper who chose Al Mina offers
 *  by email can get one "you left items in your basket" email. The server ignores it for anyone who has not chosen offer emails,
 *  and then this stays quiet for half an hour. Guests send nothing; the basket itself stays on the device. */
export function BasketSignal() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } };
    const write = (key: string, value: string | null) => { try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch { /* Private mode. */ } };
    function send(keepalive = false) {
      timer = undefined;
      if (renderedAsGuest()) return;
      const off = Number(read(offKey) ?? 0);
      if (off && Date.now() - off < offMs) return;
      let items: { id: string; quantity: number }[];
      try { items = storedCart().slice(0, 30).map(line => ({ id: line.id, quantity: Math.min(99, Math.max(1, line.quantity)) })); } catch { return; }
      const body = JSON.stringify({ items });
      if (read(sentKey) === body) return;
      void fetch('/api/customer/basket-signal', { method: 'POST', keepalive, cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body })
        .then(async response => {
          if (!response.ok) return;
          const data = await response.json() as { data?: { tracked?: boolean } };
          write(sentKey, body);
          if (data.data?.tracked === false && items.length) write(offKey, String(Date.now()));
        }).catch(() => undefined);
    }
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(send, settleMs); };
    const flush = () => { if (timer) { clearTimeout(timer); send(true); } };
    const sessionChanged = () => { write(offKey, null); write(sentKey, null); schedule(); };
    window.addEventListener('almina-cart-change', schedule);
    window.addEventListener(customerSessionEvent, sessionChanged);
    window.addEventListener('pagehide', flush);
    return () => { if (timer) clearTimeout(timer); window.removeEventListener('almina-cart-change', schedule); window.removeEventListener(customerSessionEvent, sessionChanged); window.removeEventListener('pagehide', flush); };
  }, []);
  return null;
}

