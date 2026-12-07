import Image, { getImageProps } from 'next/image';
import { preload } from 'react-dom';
import Link from './app-link';
import { ArrowRightIcon } from './storefront-icons';
import { campaignImageUrl, growthPagePath, type GrowthPage } from '@almina/contracts';
import { bannerPhoneMedia, heroArtwork, stripArtwork, type ArtworkFrames } from '../lib/storefront/artwork';

/** Tells the browser about the first slide's artwork from the page shell. The slide itself streams in after the catalogue,
 *  so without this hint the image is not requested until the last part of the document arrives. Mirrors Art's markup:
 *  phone artwork below the phone breakpoint, desktop artwork otherwise. */
export function preloadHeroArt(page: GrowthPage | undefined, cloudName?: string): void {
  if (!page) return;
  const desktop = campaignImageUrl(page.image, cloudName), mobile = campaignImageUrl(page.mobileImage, cloudName) ?? desktop;
  if (!desktop || !mobile) return;
  const sizes = '(max-width: 899px) 100vw, 1280px';
  const props = (src: string) => getImageProps({ src, alt: '', width: heroArtwork.mobile.width, height: heroArtwork.mobile.height, sizes }).props;
  if (mobile === desktop) {
    const art = props(desktop);
    preload(art.src, { as: 'image', imageSrcSet: art.srcSet, imageSizes: sizes, fetchPriority: 'high' });
    return;
  }
  const phone = props(mobile), wide = props(desktop);
  preload(phone.src, { as: 'image', imageSrcSet: phone.srcSet, imageSizes: sizes, fetchPriority: 'high', media: bannerPhoneMedia });
  preload(wide.src, { as: 'image', imageSrcSet: wide.srcSet, imageSizes: sizes, fetchPriority: 'high', media: `not ${bannerPhoneMedia}` });
}

export function campaignHref(page: GrowthPage) { return page.ctaHref || growthPagePath(page); }

function Art({ page, cloudName, eager, sizes, size, preview }: { page: GrowthPage; cloudName?: string | undefined; eager: boolean; sizes: string; size: ArtworkFrames; preview?: 'mobile' | 'desktop' | undefined }) {
  const desktop = campaignImageUrl(page.image, cloudName), mobile = campaignImageUrl(page.mobileImage, cloudName) ?? desktop;
  const src = preview === 'mobile' ? mobile : desktop;
  if (!src) return <span className="qc-banner-empty">{page.locale === 'ar' ? 'أضف صورة لعرض المعاينة' : 'Add artwork to preview it here'}</span>;
  return <picture className="qc-banner-art">
    {!preview && mobile && mobile !== desktop ? <source media={bannerPhoneMedia} srcSet={getImageProps({ src: mobile, alt: '', width: size.mobile.width, height: size.mobile.height, sizes: '100vw' }).props.srcSet} /> : null}
    <Image src={src} alt={page.imageAlt} width={size.mobile.width} height={size.mobile.height} sizes={sizes} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} />
  </picture>;
}

/** Main carousel slide (Life Pharmacy / Talabat): a fixed-height banner. 'image' is finished artwork and the whole slide is one link
 *  named by the artwork description. 'overlay' adds a real heading, text and a button on the start side, over the safe zone the
 *  designer left empty; the button is the one link and stretches over the slide so the whole banner stays tappable. */
export function HeroBanner({ page, cloudName, eager = false, preview }: { page: GrowthPage; cloudName?: string | undefined; eager?: boolean; preview?: 'mobile' | 'desktop' }) {
  const overlay = page.heroLayout === 'overlay';
  const art = <Art page={page} cloudName={cloudName} eager={eager} preview={preview} size={heroArtwork} sizes="(max-width: 899px) 100vw, 1280px" />;
  const shared = { 'data-layout': page.heroLayout, 'data-tone': page.textTone, 'data-preview': preview, dir: page.locale === 'ar' ? 'rtl' : 'ltr' } as const;
  if (!overlay) return preview ? <div className="qc-hero" {...shared}>{art}</div> : <Link className="qc-hero" {...shared} href={campaignHref(page)} aria-label={page.imageAlt || page.title}>{art}</Link>;
  return <article className="qc-hero" {...shared}>
    {art}
    <div className="qc-hero-copy">
      <h2 className="qc-hero-title">{page.title}</h2>
      {page.description ? <p className="qc-hero-text">{page.description}</p> : null}
      {page.ctaLabel ? preview ? <span className="qc-hero-cta">{page.ctaLabel}<ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" /></span>
        : <Link className="qc-hero-cta qc-stretched" href={campaignHref(page)}>{page.ctaLabel}<ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" /></Link> : null}
    </div>
  </article>;
}

/** Thin, wide section banner (Life Pharmacy "Deals under AED 49" strips): finished artwork, one link, fixed height. */
export function StripBanner({ page, cloudName, preview }: { page: GrowthPage; cloudName?: string | undefined; preview?: 'mobile' | 'desktop' }) {
  const body = <Art page={page} cloudName={cloudName} eager={false} preview={preview} size={stripArtwork} sizes="(max-width: 899px) 100vw, 1280px" />;
  return preview ? <div className="qc-strip" data-slot={page.stripSlot} data-preview={preview}>{body}</div> : <Link className="qc-strip" data-slot={page.stripSlot} href={campaignHref(page)} aria-label={page.imageAlt || page.title}>{body}</Link>;
}

export function SectionStrips({ pages, slot, cloudName }: { pages: GrowthPage[]; slot: GrowthPage['stripSlot']; cloudName?: string | undefined }) {
  const strips = pages.filter(page => page.homepagePlacement === 'strip' && page.stripSlot === slot).slice(0, 2);
  if (!strips.length) return null;
  return <section className="qc-strips" aria-label={strips[0]!.locale === 'ar' ? 'عروض' : 'Offers'}>{strips.map(page => <StripBanner key={page.slug} page={page} cloudName={cloudName} />)}</section>;
}
