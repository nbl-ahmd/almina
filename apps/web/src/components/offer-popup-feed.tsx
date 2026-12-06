import { campaignImageUrl, growthPagePath } from '@almina/contracts';
import { getHomepageCampaigns } from '../lib/server/growth';
import { getWebEnvironment } from '../lib/server/env';
import type { Locale } from '../lib/i18n';
import { OfferPopup } from './offer-popup';

/** What the popup needs, resolved on the server so the browser neither fetches campaigns nor loads the schema library. */
export type PopupOffer = {
  slug: string; locale: Locale; revision: number; title: string; description: string; imageAlt: string; ctaLabel: string;
  popupLayout: 'card' | 'image'; art: string | null; href: string;
};

/** Reads the same cached campaigns as the homepage and hands the live popup campaigns to the client popup. */
export async function OfferPopupFeed({ locale, strict = false }: { locale: Locale; strict?: boolean }) {
  const cloudName = getWebEnvironment().CLOUDINARY_CLOUD_NAME;
  const pages = strict ? await getHomepageCampaigns(locale) : await getHomepageCampaigns(locale).catch(() => []);
  const offers: PopupOffer[] = pages.filter(page => page.homepagePlacement === 'popup').map(page => ({
    slug: page.slug, locale: page.locale, revision: page.revision, title: page.title, description: page.description, imageAlt: page.imageAlt,
    ctaLabel: page.ctaLabel, popupLayout: page.popupLayout, art: campaignImageUrl(page.mobileImage || page.image, cloudName),
    href: page.ctaHref || (page.productIds.length || page.body ? growthPagePath(page) : ''),
  }));
  return offers.length ? <OfferPopup locale={locale} offers={offers} /> : null;
}
