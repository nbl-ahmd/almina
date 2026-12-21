'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useReportWebVitals } from 'next/web-vitals';
import Link from './app-link';
import { configureAnalytics, syncReplay, track } from '../lib/analytics/client';
import { consentCopy, orderSourceCopy } from '../lib/analytics/copy';
import { chooseOrderSource, orderSourceConsentKey, shownChoice } from '../lib/attribution/order-source';
import { analyticsMode, contactChannel, contactContext, googleMode, type AnalyticsConfig } from '../lib/analytics/policy';
import { internalDevice } from '../lib/analytics/internal';
import { chooseUsage, consentKey, privacyBlocked, usageChoice } from '../lib/telemetry/browser';
import type { Locale } from '../lib/i18n';

// One stable reference, so each measurement is reported once.
function reportVital(metric: { name: string; value: number }) {
  if (['LCP', 'INP', 'CLS', 'FCP', 'TTFB'].includes(metric.name)) track('$web_vitals', { [`$web_vitals_${metric.name}_value`]: metric.value });
}

/** Storefront measurement and the first-visit choice. Mounted only by the storefront layout, never on staff or wholesale screens. */
export function Analytics({ config, locale = 'en', orderSource = false, searchReports = false }: { config: AnalyticsConfig; locale?: Locale; orderSource?: boolean; searchReports?: boolean }) {
  const pathname = usePathname();
  const [ask, setAsk] = useState(false);
  const [failed, setFailed] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  // Optional cookies start off: nothing is chosen for the shopper.
  const [wanted, setWanted] = useState(false);
  const counted = useRef<string | null>(null);
  const { key, host, cookieless, ga4, ga4Advanced = false, meta, metaServer = false } = config;
  useReportWebVitals(reportVital);
  useEffect(() => {
    const synchronize = () => {
      // Staff and test devices count as a privacy block: nothing is sent and no question is asked.
      const choice = usageChoice(), blocked = privacyBlocked() || internalDevice();
      configureAnalytics({ key, host, cookieless, ga4, ga4Advanced, meta, metaServer }, analyticsMode(choice, blocked, cookieless), googleMode(choice, blocked, ga4Advanced));
      setAsk(!blocked && shownChoice(orderSource) === 'unset');
    };
    const storage = (event: StorageEvent) => { if (event.key === consentKey || event.key === orderSourceConsentKey || event.key === null) synchronize(); };
    synchronize();
    window.addEventListener('storage', storage);
    window.addEventListener('almina-usage-change', synchronize);
    return () => { window.removeEventListener('storage', storage); window.removeEventListener('almina-usage-change', synchronize); };
  }, [key, host, cookieless, ga4, ga4Advanced, meta, metaServer, orderSource]);
  useEffect(() => {
    if (counted.current === pathname) return;
    counted.current = pathname;
    syncReplay(pathname);
    track('$pageview', { locale });
  }, [pathname, locale]);
  useEffect(() => {
    // Orders also arrive by phone and WhatsApp; only the channel is recorded, never the number or message.
    const contact = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      const channel = link ? contactChannel(link.getAttribute('href') ?? '') : undefined;
      if (channel) track('contact_clicked', { channel, ...contactContext(name => link!.getAttribute(name)) });
    };
    document.addEventListener('click', contact, true);
    return () => document.removeEventListener('click', contact, true);
  }, []);
  // The question never interrupts a purchase; the same controls stay in the footer.
  if (!ask || pathname.startsWith('/checkout')) return null;
  const copy = consentCopy(locale, cookieless, searchReports, Boolean(ga4) && ga4Advanced);
  const choose = (value: 'allowed' | 'declined') => {
    if (!chooseUsage(value)) { setFailed(true); setAsk(false); return; }
    if (orderSource) chooseOrderSource(value === 'allowed');
  };
  const allCopy = [copy.body, orderSource ? orderSourceCopy(locale) : ''].filter(Boolean).join(' ');
  return <section className="consent-banner" aria-label={copy.region}>
    <div className="consent-banner-text">
      <h2>{copy.title}</h2>
      {customizing ? <>
        <div className="consent-category">
          <p><strong>{copy.essential}</strong><span>{copy.always}</span></p>
          <p>{copy.essentialDetail}</p>
        </div>
        <div className="consent-category">
          <label><strong>{copy.analytics}</strong><input type="checkbox" role="switch" checked={wanted} aria-describedby="consent-analytics" onChange={event => setWanted(event.target.checked)} /></label>
          <p id="consent-analytics">{[copy.analyticsDetail, orderSource ? orderSourceCopy(locale) : '', copy.anonymous].filter(Boolean).join(' ')}</p>
        </div>
      </> : <p>{allCopy}</p>}
      <p>{customizing ? '' : `${[copy.never, copy.anonymous, copy.change].filter(Boolean).join(' ')} `}<Link href="/privacy">{copy.privacy}</Link></p>
      {failed ? <p role="alert">{copy.failed}</p> : null}
    </div>
    <div className="consent-banner-actions">
      {customizing ? <>
        <button type="button" onClick={() => choose(wanted ? 'allowed' : 'declined')}>{copy.save}</button>
        <button type="button" onClick={() => choose('allowed')}>{copy.accept}</button>
      </> : <>
        <button type="button" onClick={() => choose('allowed')}>{copy.accept}</button>
        <button type="button" onClick={() => choose('declined')}>{copy.reject}</button>
        {/* The popup keeps its place; only what it shows changes. */}
        <button type="button" className="consent-banner-more" onClick={() => setCustomizing(true)}>{copy.customize}</button>
      </>}
    </div>
  </section>;
}
