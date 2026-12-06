'use client';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { GoogleCommerceConfiguration } from '../lib/google/commerce';
import { merchantWidgetAllowed } from '../lib/google/widget';

// Mounted by the storefront layout on every page, so it imports only types: the survey helpers (and zod)
// stay with GoogleCustomerReviews on the order-complete screens.
type MerchantWindow = Window & { merchantwidget?: { start: (options: Record<string, string | number>) => void } };

// This module loads with the first storefront page, before any navigation inside the app.
const openedPath = typeof window === 'undefined' ? null : window.location.pathname;

/** Google's script creates its frame without a title, which screen readers need. The frame appears a moment after start(). */
function titleFrame() {
  const label = () => {
    const frame = document.getElementById('merchantwidgetiframe');
    if (frame && !frame.getAttribute('title')) frame.setAttribute('title', 'Google store ratings');
    return Boolean(frame);
  };
  if (label()) return;
  const observer = new MutationObserver(() => { if (label()) observer.disconnect(); });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 10000);
}

/** Public discovery pages only; never load a rating widget in account or purchase flows. */
export function GoogleMerchantWidget({ config, nonce }: { config: GoogleCommerceConfiguration; nonce?: string | undefined }) {
  const pathname = usePathname();
  const started = useRef(false);
  // Google's script is about 240 KB and runs for a couple of hundred milliseconds. The badge is not needed to read or
  // buy anything, so it loads on the shopper's first touch, key or scroll, or after 12 seconds for a shopper who only reads.
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (wanted) return;
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    const go = () => setWanted(true);
    for (const name of events) window.addEventListener(name, go, { once: true, passive: true });
    const timer = setTimeout(go, 12000);
    return () => { clearTimeout(timer); for (const name of events) window.removeEventListener(name, go); };
  }, [wanted]);
  const allowed = merchantWidgetAllowed(config.widget, openedPath, pathname);
  useEffect(() => () => {
    if (started.current) {
      // This wrapper ID is owned by Google's published merchantwidget.js.
      // Remove the entire cross-origin frame when leaving discovery pages.
      document.getElementById('google-merchantwidget-iframe-wrapper')?.remove();
      started.current = false;
    }
  }, [allowed]);
  if (!allowed || !wanted) return null;
  function start() {
    if (started.current || !merchantWidgetAllowed(config.widget, openedPath, window.location.pathname)) return;
    try {
      const widget = (window as MerchantWindow).merchantwidget;
      if (!widget) return;
      widget.start({ merchant_id: config.merchantId, position: 'LEFT_BOTTOM', region: 'AE',
        sideMargin: 24, bottomMargin: 24, mobileSideMargin: 16, mobileBottomMargin: 100 });
      started.current = true;
      titleFrame();
    } catch { /* Optional store quality UI must never block shopping. */ }
  }
  return <Script id="google-merchant-widget" src="https://www.gstatic.com/shopping/merchant/merchantwidget.js" nonce={nonce} strategy="afterInteractive" referrerPolicy="origin" onReady={start} />;
}
