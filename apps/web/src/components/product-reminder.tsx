'use client';
import type { ComponentProps, ComponentType } from 'react';
import type { ReminderSignup as Signup } from './customer-reminders';
import { loadPart } from '../lib/load-part';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { Locale } from '../lib/i18n';
// The reminder form draws nothing until it has asked the server whether reminders are on, so it adds nothing to the first paint. Its code
// (the shared contracts, a validation library and the account wording, about 250 KB before compression) is fetched once the page is idle
// instead of with the first scripts, where it only competed with the product photo.
const ReminderSignup = dynamic(loadPart<ComponentType<ComponentProps<typeof Signup>>>(() => import('./customer-reminders').then(module => module.ReminderSignup), () => null), { ssr: false });
export function ProductReminder(props: { productId: string; stock: number; locale: Locale }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') { const handle = window.requestIdleCallback(() => setReady(true), { timeout: 3000 }); return () => window.cancelIdleCallback(handle); }
    const timer = setTimeout(() => setReady(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  return ready ? <ReminderSignup {...props} /> : null;
}
