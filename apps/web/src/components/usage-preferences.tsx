'use client';
import {SearchUsagePreferences} from './search-usage-preferences';
import { consentCopy, orderSourceCopy } from '../lib/analytics/copy';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { chooseUsage, consentKey, enableUsageReports, privacyBlocked, recordCommerceEvent, usageChoice } from '../lib/telemetry/browser';
import type { Choice } from '../lib/telemetry/reporter';
import { chooseOrderSource, orderSourceConsentKey, shownChoice } from '../lib/attribution/order-source';

/** Optional usage reporting controls, shown inside the storefront footer panel. */
const reportsCopy = {
  en: 'We use essential cookies to make Al Mina Pharmacy work properly. With your permission, we also count browsing, searches and checkout activity to improve your shopping experience, without product identities, search text, contact details or order details. Published campaign names may be included.',
  ar: 'نستخدم ملفات تعريف الارتباط الأساسية ليعمل موقع صيدلية المينة بشكل صحيح. وبإذنك نحصي أيضاً التصفح وعمليات البحث وخطوات الشراء لتحسين تجربة التسوق، دون هوية المنتجات أو كلمات البحث أو بيانات الاتصال أو تفاصيل الطلب. قد تُضمَّن أسماء الحملات المنشورة.',
};

export function UsagePreferences({locale='en',reporting=true,analytics,orderSource=false}:{locale?:'en'|'ar';reporting?:boolean;analytics?:{cookieless:boolean}|undefined;orderSource?:boolean}) {
  const pathname=usePathname();
  const copy=consentCopy(locale,analytics?.cookieless??false),ar=locale==='ar';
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
    if (!chooseUsage(value)) { setError(`${copy.failed} ${ar ? 'التحليلات الاختيارية متوقفة.' : 'Optional analytics stay off.'}`); return; }
    if (orderSource) chooseOrderSource(value === 'allowed');
    enableUsageReports(reporting && value === 'allowed'); setReportsAllowed(value === 'allowed'); setChoice(value); setEditing(false); setError('');
  }
  const stops = ar ? 'تغيير اختيارك يوقف التقارير اللاحقة وفق اختيارك السابق.' : 'Changing your choice stops future reports under your earlier choice.';
  const about = [analytics ? `${copy.body} ${copy.never}` : reporting ? reportsCopy[locale] : '', orderSource ? orderSourceCopy(locale) : '', analytics ? copy.anonymous : '', stops].filter(Boolean).join(' ');
  // Where the first-visit popup asks, the footer only needs a way back in. Without it, this panel is where we ask.
  const open = editing || (choice === 'unset' && !analytics);
  const off = blocked || choice !== 'allowed';
  return <section className="usage-preferences" aria-label={copy.settings}>
    {!ready ? <p role="status">{ar ? 'جارٍ تحميل الإعدادات…' : 'Loading cookie settings…'}</p> : open ? <>
      <h2>{copy.settings}</h2>
      <p className="usage-about">{about}</p>
      {blocked ? <p role="status">{ar ? 'تفضيل الخصوصية في متصفحك يوقف التحليلات الاختيارية.' : 'Your browser’s privacy preference turns optional analytics off.'}</p> : null}
      <div className="usage-actions"><button type="button" className="button-secondary" disabled={blocked} onClick={() => select('allowed')}>{copy.accept}</button><button type="button" className="button-secondary" onClick={() => select('declined')}>{copy.reject}</button>{editing ? <button type="button" className="usage-close" onClick={() => setEditing(false)}>{ar ? 'إغلاق' : 'Close'}</button> : null}</div>
    </> : <div className="usage-summary"><span>{off ? (ar ? 'التحليلات الاختيارية: متوقفة.' : 'Optional analytics: off.') : (ar ? 'التحليلات الاختيارية: مفعّلة.' : 'Optional analytics: on.')}</span>{analytics?.cookieless && !blocked && off ? <span>{ar ? 'يستمر الإحصاء المجهول دون ملفات تعريف الارتباط.' : 'Anonymous counts without cookies stay on.'}</span> : null}<button type="button" className="button-secondary" onClick={() => setEditing(true)}>{copy.settings}</button></div>}
    {reporting && ready && open ? <SearchUsagePreferences locale={locale} enabled={ready&&!blocked&&reportsAllowed}/> : null}
    {error ? <p role="alert" className="mt-3">{error}</p> : null}
  </section>;
}
