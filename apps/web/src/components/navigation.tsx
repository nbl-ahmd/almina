import Image from 'next/image';
import Link from './app-link';
import { getCategories, getCategoryTree, getCategoryTreeStrict } from '../lib/server/catalog';
import { getWebEnvironment } from '../lib/server/env';
import { localName, nodeHref } from '../lib/catalog/taxonomy';
import { t, type Locale, type MessageKey } from '../lib/i18n';
import { businessContact, policyLinks } from '../lib/policies';
import { StorefrontMenu } from './storefront-menu';
import { SearchBox } from './search-box';
import { NavigationLinks } from './navigation-links';
import { CartLink } from './cart-link';
import { DeliveryLocation } from './delivery-location';
import { UsagePreferences } from './usage-preferences';
import { LanguageSwitcher } from './language-switcher';
import { PhoneIcon, UserCircleIcon, EnvelopeIcon, ArrowUpIcon, ChatBubbleLeftRightIcon } from './storefront-icons';

/** `strict` is for cacheable pages: catalogue read failures fail the render rather than being cached as an empty menu. */
export async function Navigation({ locale = 'en', strict = false }: { locale?: Locale; strict?: boolean }) {
  // The menu lists main categories once they exist; until then it lists the categories themselves.
  const [list, tree] = await Promise.all([strict ? getCategories() : getCategories().catch(() => []), strict ? getCategoryTreeStrict() : getCategoryTree()]);
  const entries = tree.mains.length ? tree.mains : list.filter(category => !category.disabled);
  const categories = entries.map(category => ({ name: localName(category, locale), href: nodeHref(category) }));
  const mega = tree.mains.length ? { mains: tree.mains.map(main => ({ id: main._id, name: localName(main, locale), href: nodeHref(main) })), cloudName: getWebEnvironment().CLOUDINARY_CLOUD_NAME } : undefined;

  return <>
    <a className="skip-link" href="#main-content">{t(locale, 'skipToContent')}</a>
    <header className="storefront-header">
      <div className="storefront-utility-bar">
        <div className="chrome-container utility-content">
          <span>{t(locale, 'announcement')}</span>
          <LanguageSwitcher locale={locale} label={t(locale, 'language')} />
        </div>
      </div>
      <div className="header-identity">
        <div className="header-content chrome-container">
          <Link href="/" aria-label={t(locale, 'homeAria')} className="brand-logo">
            <Image src="/logo.png" alt="Al Mina Pharmacy" width={2789} height={910} sizes="(max-width:899px) 120px, 152px" />
          </Link>
          <div className="header-search"><SearchBox locale={locale} /></div>
          <DeliveryLocation locale={locale} />
          <div className="header-menu"><StorefrontMenu categories={categories} locale={locale} mobile /></div>
          <Link href="/account" aria-label={t(locale, 'linkAccount')} className="header-account">
            <UserCircleIcon aria-hidden="true" /><span>{t(locale, 'linkAccount')}</span>
          </Link>
          <div className="header-cart"><CartLink locale={locale} /></div>
        </div>
      </div>
      <div className="header-departments chrome-container">
        <StorefrontMenu categories={categories} locale={locale} {...(mega ? { mega } : {})} />
      </div>
      <NavigationLinks locale={locale} />
    </header>
  </>;
}

const groups: { title: MessageKey; aria: MessageKey; links: [MessageKey, string][] }[] = [
  { title: 'footerShop', aria: 'footerShopAria', links: [['linkCategories', '/categories'], ['linkOffers', '/offers'], ['linkShopBrands', '/brands']] },
  { title: 'footerHelp', aria: 'footerHelpAria', links: [['linkGuides', '/health-guides'], ['linkProductGuides', '/guides'], ['linkAbout', '/about'], ['linkContact', '/contact'], ['linkBranches', '/ras-al-khaimah'], ['linkDelivery', '/contact#delivery']] },
  { title: 'footerAccount', aria: 'footerAccountAria', links: [['linkSaved', '/saved'], ['linkAccount', '/account'], ['linkCart', '/cart']] },
];

export function Footer({ telemetryEnabled = false, analytics, orderSource = false, locale = 'en' }: { telemetryEnabled?: boolean; analytics?: { cookieless: boolean } | undefined; orderSource?: boolean; locale?: Locale }) {
  return <footer className="storefront-footer">
    <div className="chrome-container footer-content">
      <div className="footer-intro">
        <Link href="/" aria-label={t(locale, 'homeAria')}>
          <Image src="/logo.png" alt="" width={2789} height={910} sizes="144px" />
        </Link>
        <p>{t(locale, 'footerTagline')}</p>
        <span>{t(locale, 'footerLocation')}</span>
        <a href={businessContact.mapUrl} target="_blank" rel="noopener noreferrer">{t(locale, 'footerMap')}</a>
      </div>
      {groups.map(group => <nav key={group.title} aria-label={t(locale, group.aria)}>
        <h2>{t(locale, group.title)}</h2>
        {/* The product guides are English only, so the Arabic footer does not send readers to them. */}
        {group.links.filter(([, href]) => !(locale === 'ar' && href === '/guides')).map(([key, href]) => <Link href={locale === 'ar' && href === '/ras-al-khaimah' ? '/ar/ras-al-khaimah' : href} key={key}>{t(locale, key)}</Link>)}
      </nav>)}
      <div className="footer-contact">
        <h2>{t(locale, 'footerTalk')}</h2>
        <a href={`tel:${businessContact.telephone}`}><PhoneIcon aria-hidden="true" /><span dir="ltr">+971 50 482 5007</span></a>
        <a href={`mailto:${businessContact.email}`}><EnvelopeIcon aria-hidden="true" />{businessContact.email}</a>
        <a href={businessContact.whatsapp} rel="noopener noreferrer"><ChatBubbleLeftRightIcon aria-hidden="true" />{locale === 'ar' ? 'تواصل عبر واتساب' : 'Chat on WhatsApp'}</a>
      </div>
      <nav className="footer-policy" aria-label={t(locale, 'footerPoliciesAria')}>
        {policyLinks.map(policy => <Link href={policy.path} key={policy.path}>{t(locale, policy.key)}</Link>)}
      </nav>
      <div className="footer-bottom">
        <span>{t(locale, 'footerBottom')}</span>
        <LanguageSwitcher locale={locale} label={t(locale, 'language')} />
        <a href="#top"><ArrowUpIcon aria-hidden="true" />{t(locale, 'backToTop')}</a>
      </div>
      {telemetryEnabled || analytics || orderSource ? <UsagePreferences locale={locale} reporting={telemetryEnabled} analytics={analytics} orderSource={orderSource} /> : null}
    </div>
  </footer>;
}
