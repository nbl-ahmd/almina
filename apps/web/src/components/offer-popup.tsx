'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import Link from './app-link';
import type { Locale } from '../lib/i18n';
import type { PopupOffer } from './offer-popup-feed';
import { XMarkIcon } from './storefront-icons';

// Offer / information popup (Life Pharmacy, Talabat): staff publish a campaign placed as "Popup". It loads after the page
// settles, never on product, purchase or account pages, never over another dialog (the delivery sheet asks first on a first visit),
// and each campaign revision is shown once per device.
const quiet = /^(?:\/ar)?\/(?:products\/[^/]|(?:cart|checkout|account|admin)(?:\/|$))/;
const seenKey = (page: PopupOffer) => `almina.popup.${page.locale}.${page.slug}.${page.revision}`;

export function OfferPopup({ locale, offers }: { locale: Locale; offers: PopupOffer[] }) {
  const path = usePathname() ?? '/';
  const [page, setPage] = useState<PopupOffer | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (quiet.test(path)) return;
    let active = true, timer: ReturnType<typeof setTimeout> | undefined;
    const start = setTimeout(() => {
      const next = offers.find(item => { try { return localStorage.getItem(seenKey(item)) !== '1'; } catch { return false; } });
      if (!next) return;
      // Wait for any open dialog (delivery area, filters) to close; give up after ~20 seconds.
      let tries = 0;
      const attempt = () => {
        if (!active) return;
        if (document.querySelector('dialog[open], [role="dialog"][data-state="open"]')) { if (++tries < 40) timer = setTimeout(attempt, 500); return; }
        setPage(next);
      };
      attempt();
    }, 2200);
    return () => { active = false; clearTimeout(start); if (timer) clearTimeout(timer); };
  }, [path, offers]);
  useEffect(() => { if (page && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [page]);
  if (!page) return null;
  const close = () => { try { localStorage.setItem(seenKey(page), '1'); } catch { /* Shown again next visit. */ } dialog.current?.close(); setPage(null); };
  const { art, href } = page;
  // Poster popups always have a destination when staff gave a button link or the campaign has its own page.
  const ar = locale === 'ar';
  return <dialog ref={dialog} className="qc-sheet qc-popup" aria-labelledby="offer-popup-title" onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === dialog.current) close(); }} dir={ar ? 'rtl' : 'ltr'}>
    <button type="button" className="qc-sheet-close" onClick={close} aria-label={ar ? 'إغلاق' : 'Close'}><XMarkIcon className="icon" /></button>
    {page.popupLayout === 'image' && art ? <div className="qc-popup-poster">
      <h2 id="offer-popup-title" className="sr-only">{page.title}</h2>
      {href ? <Link href={href} onClick={close} className="qc-popup-poster-art" aria-label={page.imageAlt || page.title}><Image src={art} alt="" fill sizes="(max-width: 599px) 100vw, 420px" loading="eager" /></Link>
        : <div className="qc-popup-poster-art"><Image src={art} alt={page.imageAlt} fill sizes="(max-width: 599px) 100vw, 420px" loading="eager" /></div>}
      {href ? <Link className="button qc-popup-poster-cta" href={href} onClick={close}>{page.ctaLabel || (ar ? 'تسوق الآن' : 'Shop now')}</Link> : <button type="button" className="button qc-popup-poster-cta" onClick={close}>{ar ? 'حسناً' : 'Got it'}</button>}
    </div> : <div className="qc-popup-body">
      {art ? <div className="qc-popup-art"><Image src={art} alt={page.imageAlt} fill sizes="(max-width: 599px) 100vw, 480px" loading="eager" /></div> : null}
      <div className="qc-popup-copy">
        <h2 id="offer-popup-title">{page.title}</h2>
        {page.description ? <p>{page.description}</p> : null}
        <div className="qc-popup-actions">
          {href && page.ctaLabel ? <Link className="button" href={href} onClick={close}>{page.ctaLabel}</Link> : null}
          <button type="button" className={href && page.ctaLabel ? 'qc-popup-dismiss' : 'button'} onClick={close}>{href && page.ctaLabel ? (ar ? 'ليس الآن' : 'Not now') : (ar ? 'حسناً' : 'Got it')}</button>
        </div>
      </div>
    </div>}
  </dialog>;
}
