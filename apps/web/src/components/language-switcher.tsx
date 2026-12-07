'use client';
import { usePathname, useRouter } from 'next/navigation';
import { localeCookie, type Locale } from '../lib/i18n';

const englishLocal = /^\/ras-al-khaimah(\/|$)/, arabicLocal = /^\/ar\/ras-al-khaimah(\/|$)/;
/** The local pages (branches, areas, hotels) have an English and an Arabic address with the same slug. Other pages answer the
 *  language preference at their own address. */
export function localCounterpart(pathname: string, next: Locale) {
  if (next === 'ar' && englishLocal.test(pathname)) return '/ar' + pathname;
  if (next === 'en' && arabicLocal.test(pathname)) return pathname.slice(3);
  return null;
}

/** Switches the storefront language preference. The choice is a UI preference only; content stays CMS-reviewed. */
export function LanguageSwitcher({ locale, label, size = 'compact' }: { locale: Locale; label: string; size?: 'compact' | 'default' }) {
  const router = useRouter(), pathname = usePathname();
  function choose(next: Locale) {
    const target = localCounterpart(pathname, next);
    if (next === locale && !target) return;
    document.cookie = `${localeCookie}=${next}; path=/; max-age=31536000; samesite=lax`;
    // A full load: the shell's language and direction are set by the layout, which a client navigation keeps.
    if (target) window.location.assign(target + window.location.search);
    else router.refresh();
  }
  const dimensions = size === 'default' ? 'text-sm' : 'text-[13px]';
  // Opt out of inherited commerce-button styling; these are quiet utility actions.
  const style = (active: boolean) => `${dimensions} inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-none border-0 bg-transparent px-1 py-2 [font-family:inherit] leading-5  underline-offset-4 decoration-1  hover:underline focus-visible:outline-2 focus-visible:outline-offset-2  motion-safe:active:scale-[0.97] ${active ? 'font-semibold' : 'font-normal  no-underline'}`;
  return <div className="language-switcher flex shrink-0 items-center gap-2" aria-label={label} role="group" dir="ltr">
    <button data-slot="language-option" type="button" lang="en" aria-pressed={locale === 'en'} className={style(locale === 'en')} onClick={() => choose('en')}>English</button>
    <span aria-hidden="true">/</span>
    <button data-slot="language-option" type="button" lang="ar" dir="rtl" aria-pressed={locale === 'ar'} className={style(locale === 'ar')} onClick={() => choose('ar')}>العربية</button>
  </div>;
}
