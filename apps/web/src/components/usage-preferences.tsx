'use client';
import {SearchUsagePreferences} from './search-usage-preferences';
import { consentCopy, orderSourceCopy } from '../lib/analytics/copy';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { chooseUsage, consentKey, enableUsageReports, privacyBlocked, recordCommerceEvent, usageChoice } from '../lib/telemetry/browser';
import type { Choice } from '../lib/telemetry/reporter';
import { chooseOrderSource, orderSourceConsentKey, shownChoice } from '../lib/attribution/order-source';

/** Optional usage reporting controls, shown inside the storefront footer panel. */
const reportsCopy = 'Help improve shopping and checkout with optional usage reports. Reports count browsing, searches and checkout activity without product identities, search text, contact details or order details. Published campaign names may be included.';

export function UsagePreferences({locale='en',reporting=true,analytics,orderSource=false}:{locale?:'en'|'ar';reporting?:boolean;analytics?:{cookieless:boolean}|undefined;orderSource?:boolean}) {
  const pathname=usePathname();
  useEffect(()=>{const timer=setTimeout(()=>recordCommerceEvent('page_viewed'),0);return()=>clearTimeout(timer);},[pathname]);
  const [choice, setChoice] = useState<Choice>('unset');
  const [blocked, setBlocked] = useState(true);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  // The permission in force, which differs from the shown choice while the order wording is being asked.
  const [reportsAllowed, setReportsAllowed] = useState(false);
  useEffect(() => {
    let mounted = true;
    const synchronize = () => {
      const privacy = privacyBlocked(), allowed = usageChoice() === 'allowed';
      // Reports continue under an earlier permission; only the order source waits for the new one.
      enableUsageReports(reporting && allowed && !privacy);
      // A browser that blocks reports is not asked again.
      setReportsAllowed(allowed); setChoice(privacy ? usageChoice() : shownChoice(orderSource)); setBlocked(privacy); setReady(true);
    };
    void Promise.resolve().then(() => { if (mounted) synchronize(); });
    const storage = (event: StorageEvent) => { if (event.key === consentKey || event.key === orderSourceConsentKey || event.key === null) synchronize(); };
    const failure = () => recordCommerceEvent('client_error');
    window.addEventListener('storage', storage); window.addEventListener('error', failure); window.addEventListener('unhandledrejection', failure);
    // The first-visit banner records the same choice.
    window.addEventListener('almina-usage-change', synchronize);
    return () => {
      mounted = false; enableUsageReports(false); window.removeEventListener('storage', storage);
      window.removeEventListener('error', failure); window.removeEventListener('unhandledrejection', failure);
      window.removeEventListener('almina-usage-change', synchronize);
    };
  }, [reporting, orderSource]);
  function select(value: 'allowed' | 'declined') {
    if (value === 'allowed' && privacyBlocked()) return;
    if (!chooseUsage(value)) { setError('Your preference could not be saved. Optional reports remain disabled.'); return; }
    if (orderSource) chooseOrderSource(value === 'allowed');
    enableUsageReports(reporting && value === 'allowed'); setReportsAllowed(value === 'allowed'); setChoice(value); setEditing(false); setError('');
  }
  return <section className="usage-preferences border-t py-6 text-sm" aria-label="Optional usage reports">
    {!ready ? <p role="status">Loading usage preferences…</p> : choice === 'unset' || editing ? <>
      <h2 className="mb-2 text-base font-semibold">Optional usage reports</h2>
      {analytics ? <p className="max-w-[70ch] leading-6">{[consentCopy(locale, analytics.cookieless).body, orderSource ? orderSourceCopy(locale) : '', consentCopy(locale, analytics.cookieless).without].filter(Boolean).join(' ')} Changing your preference stops future reports under your earlier choice.</p>
        : <p className="max-w-[70ch] leading-6">{reporting ? `${reportsCopy} ` : ''}{orderSource ? `${orderSourceCopy('en')} ` : ''}Changing your preference stops future reports.</p>}
      {blocked ? <p role="status">Your browser’s privacy preference disables optional reports.</p> : null}
      <div className="flex flex-wrap gap-3"><button type="button" disabled={blocked} onClick={() => select('allowed')}>Allow optional reports</button><button type="button" className="button-secondary" onClick={() => select('declined')}>Decline optional reports</button></div>
    </> : <div className="flex flex-wrap items-center gap-3"><span>Optional usage reports: {blocked || choice !== 'allowed' ? 'off' : 'on'}.</span>{analytics?.cookieless && !blocked && choice !== 'allowed' ? <span>Anonymous counts without cookies stay on.</span> : null}<button type="button" className="button-secondary" onClick={() => setEditing(true)}>Usage preferences</button></div>}
    {reporting ? <SearchUsagePreferences locale={locale} enabled={ready&&!blocked&&reportsAllowed}/> : null}
    {error ? <p role="alert" className="mt-3">{error}</p> : null}
  </section>;
}
