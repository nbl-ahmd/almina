import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { locale as pathLocale } from 'next/root-params';
import { localeCookie, parseLocale, type Locale } from '../i18n';

/** Reads the storefront language preference. Absent or invalid values fall back to English.
 *  Cacheable public pages (app/(public)/edge/[locale]) take the language from their path, so they never touch the cookie
 *  and can be shared; every other route reads the cookie as before. */
export const getLocale = cache(async (): Promise<Locale> => {
  // Root params exist only while rendering a route; a server action (cart, language) has none and uses the cookie.
  // Next throws that refusal synchronously, before any promise exists, so a `.catch()` on the call would never see it.
  let fromPath: string | undefined;
  try { fromPath = await pathLocale(); } catch { fromPath = undefined; }
  if (fromPath) return parseLocale(fromPath);
  return parseLocale((await cookies()).get(localeCookie)?.value);
});
