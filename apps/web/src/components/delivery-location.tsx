'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState, type ComponentType } from 'react';
import { loadPart } from '../lib/load-part';
import { DeliverySheetFailure } from './load-failure';
import type { DeliverySheetProps } from './delivery-sheet';
import { t, emirateLabel, type Locale } from '../lib/i18n';
import { areaEvent, openDeliveryEvent as openEvent, savedArea, deliveryPromptAllowed, locationPromptSkipped, type DeliveryArea, type OpenDelivery } from '../lib/location/browser';
import { Icon } from './storefront-icon';
import { ChevronDownIcon } from './storefront-icons';
// The sheet (map, address forms, response validation) is fetched only when a customer opens it or the first-visit prompt is due,
// so the header chip on every page stays light.
const DeliverySheet = dynamic(loadPart<{ default: ComponentType<DeliverySheetProps> }>(() => import('./delivery-sheet'), { default: DeliverySheetFailure }), { ssr: false });
const promptKey = 'almina.delivery-prompt.v1';
export function DeliveryAreaPrompt({ locale = 'en' }: { locale?: Locale }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const sync = () => { try { setShow(!savedArea() && localStorage.getItem(promptKey) !== 'dismissed'); } catch { setShow(false); } };
    queueMicrotask(sync); window.addEventListener(areaEvent, sync);
    return () => window.removeEventListener(areaEvent, sync);
  }, []);
  if (!show) return null;
  return <aside className="border-t" aria-label={t(locale,'areaPromptAria')}><div className="mx-auto flex max-w-[1344px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-xs md:px-6 lg:px-8"><Icon name="pin" /><span>{t(locale,'areaPrompt')}</span><button type="button" className="min-h-9 rounded-full bg-white px-3 py-1 text-xs" onClick={() => window.dispatchEvent(new Event(openEvent))}>{t(locale,'areaChoose')}</button><button type="button" className="ml-auto min-h-9 rounded-full border-transparent bg-transparent px-3 py-1 text-xs font-normal" onClick={() => { try { localStorage.setItem(promptKey, 'dismissed'); } catch { /* Dismiss for this visit when storage is unavailable. */ } setShow(false); }}>{t(locale,'areaNotNow')}</button></div></aside>;
}
const autoOpenKey = 'almina.delivery-autoopen.v1';

export function DeliveryLocation({ locale = 'en' }: { locale?: Locale }) {
  const [area, setArea] = useState<DeliveryArea | null>(null);
  const [openSignal, setOpenSignal] = useState(0);
  const [wanted, setWanted] = useState<OpenDelivery>({});
  useEffect(() => {
    const sync = () => setArea(savedArea());
    const open = (event?: Event) => { setWanted((event instanceof CustomEvent ? event.detail as OpenDelivery | null : null) ?? {}); setOpenSignal(value => value + 1); };
    queueMicrotask(sync); window.addEventListener(areaEvent, sync); window.addEventListener('storage', sync); window.addEventListener(openEvent, open);
    // A first-time visitor is asked once per visit, a moment after the page settles, unless they are on a product page or already
    // adding something to the cart by then (both are checked again when the time comes, because they may have moved on). The native prompt only appears when they tap the
    // button inside the sheet, which is what browsers require for location, so this never triggers a silent block.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (deliveryPromptAllowed(location.pathname) && !savedArea() && !locationPromptSkipped() && sessionStorage.getItem(autoOpenKey) !== '1') {
        timer = setTimeout(() => { if (deliveryPromptAllowed(location.pathname) && !savedArea() && !document.querySelector('.add-to-cart[aria-busy="true"]') && !document.querySelector('dialog[aria-labelledby="delivery-area-heading"][open]')) { try { sessionStorage.setItem(autoOpenKey, '1'); } catch { /* Ask again next page. */ } open(); } }, 1400);
      }
    } catch { /* Storage can be unavailable; the header chip still works. */ }
    const shopping = () => { if (timer) clearTimeout(timer); };
    window.addEventListener('almina-cart-change', shopping);
    return () => { shopping(); window.removeEventListener('almina-cart-change', shopping); window.removeEventListener(areaEvent, sync); window.removeEventListener('storage', sync); window.removeEventListener(openEvent, open); };
  }, []);
  return <><div className="header-location flex min-w-0 justify-end">
    <button data-slot="delivery-selector" type="button" className="delivery-selector" onClick={() => window.dispatchEvent(new Event(openEvent))}>
      {/* Talabat "Deliver to Apartment ▾": plain text, no pill or pin; the place truncates before it can reach the logo. */}
      <span className="delivery-label" title={area ? `${area.city}, ${emirateLabel(locale,area.emirate)}` : t(locale,'areaChooseYours')}>
        <span className="delivery-eyebrow">{t(locale,'areaDeliverTo')}</span>
        <span className="delivery-place"><span className="delivery-place-name">{area ? area.city : t(locale,'areaChooseYours')}</span><ChevronDownIcon className="delivery-chevron" aria-hidden="true" /></span>
      </span>
    </button></div>
    {openSignal > 0 ? <DeliverySheet locale={locale} openSignal={openSignal} wanted={wanted} /> : null}
  </>;
}
