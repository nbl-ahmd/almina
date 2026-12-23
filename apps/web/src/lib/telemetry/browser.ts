import type { CommerceEvent } from '@almina/contracts/commerce-events';
import { track } from '../analytics/client';
import { internalDevice } from '../analytics/internal';
import { createCommerceReporter, consentKey, type Choice } from './reporter';
export { consentKey } from './reporter';
export function privacyBlocked() {
  if (typeof navigator === 'undefined') return true;
  return navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}
let storageFailure=false;
export function usageChoice(): Choice {
  if(storageFailure)return 'declined';
  try {
    const value = localStorage.getItem(consentKey);
    if (value === 'allowed' || value === 'declined') return value;
    // An earlier refusal still stands.
    return ['almina.optional-usage.v1', 'almina.optional-usage.v2', 'almina.optional-usage.v3'].some(old => localStorage.getItem(old) === 'declined') ? 'declined' : 'unset';
  }
  catch { return 'unset'; }
}
/** Robots would swamp the counts now that they no longer need permission. */
const automated = () => navigator.webdriver === true || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent);
/** The shop's own daily totals: which step happened, never who, what product or which words. Nothing is stored on the device and no
 *  identifier is sent, so they do not wait for permission. A privacy signal or a staff device still stops them. */
const reporter = createCommerceReporter({ allowed: () => typeof window !== 'undefined' && !window.location.pathname.startsWith('/admin') && !window.location.hostname.startsWith('admin.')
  && !privacyBlocked() && !internalDevice() && (usageChoice() === 'allowed' || !automated()),
  consented: () => usageChoice() === 'allowed',
  send: (body, signal) => fetch('/api/commerce-events', { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
    referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' }, body: JSON.stringify(body), signal }),
});
/** First-party daily counters, plus analytics when configured. `details` goes to analytics only and is filtered there. */
export function recordCommerceEvent(event: CommerceEvent, campaign?: string, details: Record<string, unknown> = {}) {
  reporter.record(event, campaign);
  // Analytics counts page views itself, on every route change.
  if (event !== 'page_viewed') track(event, { ...details, ...(campaign ? { campaign } : {}) });
}
export const enableUsageReports = reporter.enable;
export function chooseUsage(value: 'allowed' | 'declined') {
  try { localStorage.setItem(consentKey, value); storageFailure=false; } catch { storageFailure=true;window.dispatchEvent(new Event('almina-usage-change'));return false; }
  window.dispatchEvent(new Event('almina-usage-change')); return true;
}
