export type CarouselBanner = { _id?: unknown; image?: unknown; cloudinaryImages?: unknown; locale?: unknown };

/** The homepage reads the newest 25 banners, keeps those for the visitor's language and shows the first eight. */
export const carouselWindow = 25;
export const carouselSlots = 8;

/** Which languages each banner is in the homepage carousel for. `newest` is the newest-first list the storefront reads. */
export function carouselLanguages(newest: readonly CarouselBanner[]): Map<string, ('English' | 'Arabic')[]> {
  const shown = new Map<string, ('English' | 'Arabic')[]>();
  const withArtwork = newest.slice(0, carouselWindow).filter(banner => (typeof banner.image === 'string' && banner.image) || (Array.isArray(banner.cloudinaryImages) && banner.cloudinaryImages.length));
  for (const [locale, language] of [['en', 'English'], ['ar', 'Arabic']] as const) {
    const other = locale === 'en' ? 'ar' : 'en';
    for (const banner of withArtwork.filter(item => item.locale !== other).slice(0, carouselSlots)) {
      const id = String(banner._id);
      shown.set(id, [...(shown.get(id) ?? []), language]);
    }
  }
  return shown;
}
