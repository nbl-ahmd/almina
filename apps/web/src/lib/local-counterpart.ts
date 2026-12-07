import type { Locale } from './i18n';

const englishLocal = /^\/ras-al-khaimah(\/|$)/, arabicLocal = /^\/ar\/ras-al-khaimah(\/|$)/;
/** The local pages (branches, areas, hotels) have an English and an Arabic address with the same slug. Other pages answer the
 *  language preference at their own address. */
export function localCounterpart(pathname: string, next: Locale) {
  if (next === 'ar' && englishLocal.test(pathname)) return '/ar' + pathname;
  if (next === 'en' && arabicLocal.test(pathname)) return pathname.slice(3);
  return null;
}
