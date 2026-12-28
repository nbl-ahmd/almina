'use client';
import type { ComponentProps, ComponentType } from 'react';
import type { Toaster as SonnerToaster } from 'sonner';
import { loadPart } from '../lib/load-part';
import dynamic from 'next/dynamic';

const Toaster = dynamic(loadPart<ComponentType<ComponentProps<typeof SonnerToaster>>>(() => import('sonner').then(library => library.Toaster), () => null), { ssr: false });

/** Top centre: clear of the phone tab and cart bars and the desktop cart card. */
export function ShopToaster({ rtl }: { rtl: boolean }) {
  return <Toaster position="top-center" dir={rtl ? 'rtl' : 'ltr'} closeButton visibleToasts={3} duration={5000}
    toastOptions={{ style: { fontFamily: 'inherit', borderRadius: '12px' } }} />;
}
