'use client';
import { useEffect } from 'react';
import { orderSourceConsentKey, rememberLanding, syncOrderSource } from '../lib/attribution/order-source';
import { consentKey } from '../lib/telemetry/browser';

let landed = false;

/** Mounted on storefront pages only while order attribution is enabled. Renders nothing. */
export function OrderSourceCapture() {
  useEffect(() => {
    // Once per document load: later in-site navigation is not a new arrival.
    if (!landed) { landed = true; rememberLanding(window.location.href, document.referrer); }
    else syncOrderSource();
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key === consentKey || event.key === orderSourceConsentKey) syncOrderSource();
    };
    window.addEventListener('storage', storage);
    window.addEventListener('almina-usage-change', syncOrderSource);
    return () => { window.removeEventListener('storage', storage); window.removeEventListener('almina-usage-change', syncOrderSource); };
  }, []);
  return null;
}
