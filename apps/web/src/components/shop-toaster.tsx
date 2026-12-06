'use client';
import dynamic from 'next/dynamic';

const Toaster = dynamic(() => import('sonner').then(library => library.Toaster), { ssr: false });

/** Top centre: clear of the phone tab and cart bars and the desktop cart card. */
export function ShopToaster({ rtl }: { rtl: boolean }) {
  return <Toaster position="top-center" dir={rtl ? 'rtl' : 'ltr'} closeButton visibleToasts={3} duration={5000}
    toastOptions={{ style: { fontFamily: 'inherit', borderRadius: '12px' } }} />;
}
