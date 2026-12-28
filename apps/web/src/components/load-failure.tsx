'use client';
import { useEffect, useRef } from 'react';
import { refreshPage } from '../lib/load-part';
import { Button } from './ui/button';

const copy = (ar: boolean) => ({
  title: ar ? 'تعذر تحميل الخريطة' : 'The map couldn’t load',
  text: ar ? 'حدّث الصفحة لإكمال اختيار الموقع. تبقى سلتك كما هي.' : 'Refresh the page to set your location. Your cart stays as it is.',
  refresh: ar ? 'تحديث الصفحة' : 'Refresh page', close: ar ? 'إغلاق' : 'Close',
});
/** Fills the space of a map that could not be downloaded. */
export function MapLoadFailure({ locale = 'en' }: { locale?: 'en' | 'ar' }) {
  const c = copy(locale === 'ar');
  return <div role="alert" className="grid h-full min-h-60 w-full content-center justify-items-center gap-3 bg-surface p-6 text-center text-sm">
    <strong className="text-base">{c.title}</strong><span className="max-w-xs">{c.text}</span>
    <Button type="button" onClick={refreshPage}>{c.refresh}</Button>
  </div>;
}
/** Stands in for the delivery sheet, and like it opens on every new signal. */
export function DeliverySheetFailure({ locale = 'en', openSignal }: { locale?: 'en' | 'ar'; openSignal: number }) {
  const c = copy(locale === 'ar'), dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (openSignal > 0 && !dialog.current?.open) dialog.current?.showModal(); }, [openSignal]);
  return <dialog ref={dialog} aria-labelledby="delivery-area-heading" className="qc-sheet delivery-area-sheet"><div role="alert" className="qc-sheet-body grid gap-3">
    <h2 id="delivery-area-heading" className="qc-sheet-title">{c.title}</h2><p className="m-0 text-sm">{c.text}</p>
    <Button type="button" className="min-h-12 w-full rounded-xl" onClick={refreshPage}>{c.refresh}</Button>
    <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>{c.close}</Button>
  </div></dialog>;
}
