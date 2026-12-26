'use client';

import { useEffect, useRef, useState } from 'react';
import { appliedCouponSchema } from '@almina/contracts';
import { couponError, couponRateLimited, readCoupon, saveCoupon } from '../lib/checkout/coupon';
import { customerRead, customerSessionEvent } from '../lib/account/session-hint';
import { money, type CartLine } from '../lib/catalog/model';
import type { Locale } from '../lib/i18n';
import { CouponField } from './coupon-field';

/** Answers a basket change cannot fix. Re-checking them would count against the shopper's code-attempt limit. */
const settled = new Set(['COUPON_UNAVAILABLE', 'COUPON_ALREADY_USED', 'RATE_LIMITED']);

export function CartCoupon({ lines, locale, saleOnly = false }: { lines: CartLine[]; locale: Locale; saleOnly?: boolean }) {
  // The cart can render on the server, so the saved coupon (session storage) is read after hydration.
  const [request, setRequest] = useState<{ code: string } | null>(null);
  useEffect(() => { const code = readCoupon(); if (code) queueMicrotask(() => setRequest(current => current ?? { code })); }, []);
  const [checked, setChecked] = useState<{ request: NonNullable<typeof request>; items: string; discount?: number; error?: string } | null>(null);
  // Unknown until the session is read; an unreadable session is left to the server to judge.
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const read = () => { void customerRead('/api/customer/me').then(response => { if (active) setSignedIn(response.status !== 401); }).catch(() => { if (active) setSignedIn(true); }); };
    read();
    window.addEventListener(customerSessionEvent, read);
    return () => { active = false; window.removeEventListener(customerSessionEvent, read); };
  }, []);
  const items = JSON.stringify(lines.map(line => ({ productId: line.id, quantity: line.quantity })));
  const refused = useRef<{ code: string } | null>(null);
  const current = checked?.request === request && (checked.items === items || settled.has(checked.error ?? '')) ? checked : null;
  useEffect(() => {
    if (!request) return;
    if (!signedIn) { if (signedIn === false) saveCoupon(request.code); return; }
    if (refused.current === request) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    async function validate(next: NonNullable<typeof request>) {
      try {
        const response = await fetch('/api/growth/coupon-preview', {
          method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' },
          body: JSON.stringify({ couponCode: next.code, items: JSON.parse(items) }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.code ?? 'SERVICE_UNAVAILABLE');
        const result = appliedCouponSchema.parse(body.data);
        if (controller.signal.aborted) return;
        setChecked({ request: next, items, discount: result.discountMinor });
        saveCoupon(result.code);
      } catch (cause) {
        if (controller.signal.aborted) return;
        const error = cause instanceof Error ? cause.message : '';
        if (error === 'COUPON_SIGN_IN_REQUIRED') { setSignedIn(false); return; }
        if (settled.has(error)) refused.current = next;
        setChecked({ request: next, items, error });
        if (error === 'COUPON_UNAVAILABLE' || error === 'COUPON_NOT_APPLICABLE' || error === 'COUPON_MINIMUM' || error === 'COUPON_ALREADY_USED') saveCoupon('');
      }
    }
    void validate(request);
    return () => controller.abort();
  }, [items, request, signedIn]);
  const ar = locale === 'ar';
  const signedOut = signedIn === false;
  const busy = !!request && !current && !signedOut;
  const message = !signedOut && current?.error ? (current.error === 'RATE_LIMITED' ? couponRateLimited(locale) : couponError(current.error, locale)) || (ar ? 'تعذّر التحقق من الرمز. حاول مرة أخرى.' : 'Couldn’t check the coupon. Try again.') : '';
  return <>
    <CouponField locale={locale} code={!signedOut && current?.discount ? current.request.code : ''} busy={busy} disabled={busy} error={message} saleOnly={saleOnly}
      signIn={signedOut ? { code: request?.code ?? '' } : undefined}
      onApply={code => setRequest({ code })} onRemove={() => { setRequest(null); saveCoupon(''); }} />
    {!signedOut && current?.discount && <p role="status" className="m-0 mb-3 flex items-center justify-between gap-2 text-sm"><span>{ar ? 'خصم الرمز المقدّر' : 'Estimated coupon savings'}</span><strong>−{money(current.discount / 100, locale)}</strong></p>}
  </>;
}
