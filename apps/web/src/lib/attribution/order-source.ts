/** Browser side of order attribution: remember how this visit arrived, and hand it to checkout only with permission. */
import { campaignTag, marketingAttribution, referringDomain, type MarketingAttribution } from '@almina/contracts/marketing-attribution';
import { privacyBlocked, usageChoice } from '../telemetry/browser';
import type { Choice } from '../telemetry/reporter';

/** Separate from the usage choice: permission given before orders carried a source does not cover it. */
export const orderSourceConsentKey = 'almina.order-source-consent.v1';
export const orderSourceKey = 'almina.order-source.v1';
const lifetime = 24 * 60 * 60 * 1000;
/** Payment and sign-in pages send the shopper back; they are not where the shopper came from. */
const returnSites = new Set(['checkout.stripe.com', 'accounts.google.com']);

/** The source a landing address and referrer describe, or `undefined` for a direct or internal visit. */
export function landingSource(address: string, referrer: string): MarketingAttribution | undefined {
  let url: URL;
  try { url = new URL(address); } catch { return undefined; }
  let referrerDomain: string | undefined;
  try {
    const from = new URL(referrer);
    if (from.protocol === 'https:' || from.protocol === 'http:') referrerDomain = referringDomain(from.hostname);
  } catch { /* No referrer. */ }
  if (referrerDomain && (referrerDomain === referringDomain(url.hostname) || returnSites.has(referrerDomain))) referrerDomain = undefined;
  const tag = (name: string) => campaignTag(url.searchParams.get(name));
  return marketingAttribution({ source: tag('utm_source'), medium: tag('utm_medium'), campaign: tag('utm_campaign'), referrerDomain });
}

/** This document's arrival. Held in memory, and stored only while permission allows. */
let landing: { expires: number; source: MarketingAttribution } | undefined;

export function orderSourceAllowed() {
  if (privacyBlocked() || usageChoice() !== 'allowed') return false;
  try { return localStorage.getItem(orderSourceConsentKey) === 'allowed'; } catch { return false; }
}

/** What a consent control should show. An earlier permission did not mention orders, so it is asked again while order
 *  attribution is on; an earlier refusal stands. */
export function shownChoice(orderSource: boolean): Choice {
  const value = usageChoice();
  if (!orderSource || value !== 'allowed') return value;
  try { return localStorage.getItem(orderSourceConsentKey) === 'allowed' ? value : 'unset'; } catch { return 'unset'; }
}

/** Stores the latest arrival while allowed and removes it otherwise. A direct visit keeps the earlier source. */
export function syncOrderSource() {
  try {
    if (!orderSourceAllowed()) { sessionStorage.removeItem(orderSourceKey); return; }
    if (landing && landing.expires > Date.now()) sessionStorage.setItem(orderSourceKey, JSON.stringify(landing));
  } catch { /* Commerce never depends on attribution storage. */ }
}

export function rememberLanding(address: string, referrer: string) {
  const source = landingSource(address, referrer);
  landing = source ? { expires: Date.now() + lifetime, source } : undefined;
  syncOrderSource();
}

/** Where this visit came from, from this page's memory only: for the anonymous count of orders by source. It is never stored on the
 *  device or sent with the order; `orderSource` alone decides what an order may keep. */
export function visitSource(): MarketingAttribution | undefined {
  return landing && landing.expires > Date.now() ? landing.source : undefined;
}

/** Called only by the controls that show the order-source wording. */
export function chooseOrderSource(allowed: boolean) {
  try {
    if (allowed) localStorage.setItem(orderSourceConsentKey, 'allowed');
    else localStorage.removeItem(orderSourceConsentKey);
  } catch { /* Unsaved permission means no attribution. */ }
  syncOrderSource();
  // The other consent control re-reads both permissions.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('almina-usage-change'));
}

/** What checkout may attach to an order now. */
export function orderSource(): MarketingAttribution | undefined {
  try {
    if (!orderSourceAllowed()) { sessionStorage.removeItem(orderSourceKey); return undefined; }
    const stored = JSON.parse(sessionStorage.getItem(orderSourceKey) ?? 'null') as { expires?: unknown; source?: unknown } | null;
    return typeof stored?.expires === 'number' && stored.expires > Date.now() ? marketingAttribution(stored.source) : undefined;
  } catch { return undefined; }
}
