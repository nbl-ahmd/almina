'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronDownIcon } from './storefront-icons';
import type { Locale } from '../lib/i18n';

/** Long catalogue text, cut to a few lines with a "Read more" button. The whole text is always in the page (search engines and screen readers get
 *  all of it), and reaching a link inside the cut part with the keyboard opens it. `about` names what opens for screen readers. */
export function ReadMore({ children, locale, about, intro = false }: { children: ReactNode; locale: Locale; about: string; /** A page's opening text: two lines on a phone, whole on a wide screen. */ intro?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ar = locale === 'ar';
  return <div className={intro ? 'read-more read-more-intro' : 'read-more'} data-open={open}>
    <div id={id} className="read-more-text" onFocusCapture={() => setOpen(true)}>{children}</div>
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      {open ? (ar ? 'عرض أقل' : 'Show less') : (ar ? 'اقرأ المزيد' : 'Read more')}<span className="sr-only">: {about}</span>
      <ChevronDownIcon aria-hidden="true" />
    </button>
  </div>;
}
