import Link from './app-link';
import { Breadcrumb } from './storefront';
import { StructuredData } from './structured-data';
import { metadataFor } from '../lib/server/seo';
import { getWebEnvironment } from '../lib/server/env';
import { breadcrumbData, type Query } from '../lib/seo';
import { businessContact, policyPaths } from '../lib/policies';


/** Title, description and canonical for the privacy page; shared by the per-request route and its cacheable twin. */
export function privacyMetadata(query: Query = {}) {
  return metadataFor(
    'Privacy policy',
    'How Al Mina Pharmacy collects, uses and protects account, order and website information.',
    policyPaths.privacy,
    query,
  );
}

export function PrivacyPage() {
  const { WEB_ORIGIN: origin, POSTHOG_PROJECT_KEY: analytics, POSTHOG_COOKIELESS_ENABLED: cookieless, GA4_MEASUREMENT_ID: google, GA4_CONSENT_MODE: consentMode, ORDER_ATTRIBUTION_ENABLED: orderSource, COMMERCE_TELEMETRY_ENABLED: usageReports, META_PIXEL_ID: metaPixel, META_SERVER_EVENTS_ENABLED: metaServer } = getWebEnvironment();
  // The footer shows Cookie settings only while one of these is on, and the search control only with usage reports.
  const preferences = Boolean(analytics || orderSource || usageReports);
  return <>
    <StructuredData data={breadcrumbData(origin, [{ name: 'Home', path: '/' }, { name: 'Privacy policy', path: policyPaths.privacy }])} />
    <Breadcrumb title="Privacy policy" />
    <article className="policy-page mx-auto max-w-3xl rounded-2xl border bg-white p-6 md:p-9">
      <p className="mb-2 text-xs font-semibold tracking-wide uppercase">Store policy</p>
      <h1 className="mb-3 text-3xl font-semibold tracking-[-0.03em] md:text-4xl">Privacy policy</h1>
      <p className="text-sm leading-7">Last updated 2026-12-07. This policy explains what information Al Mina Pharmacy collects when you use this website, create an account or place an order, why we use it and the choices you have. You can shop and check out as a guest without creating an account.</p>

      <h2 className="mt-8 text-xl font-semibold">Delivery location and maps</h2>
      <p className="mt-2 text-sm leading-7">When you choose a delivery pin, we use its latitude and longitude to check delivery coverage, select a pharmacy with available stock and fulfil your order. The pin is stored with your order and with an address you choose to save. Device location is requested only when you select “Use my current location”; you may instead place a pin manually. Where location-based delivery is enabled, a delivery pin is required to check coverage.</p>
      <p className="mt-2 text-sm leading-7">Opening a map loads OpenStreetMap tiles; its tile service receives your network address and the viewed map area. When you request address lookup, the selected coordinates are sent to our configured geocoding provider, OpenStreetMap Nominatim or Geoapify, to suggest address details. We do not send your name, email, cart or payment details with that lookup. Check and complete the suggested address before ordering.</p>

      <h2 className="mt-8 text-xl font-semibold">Google Customer Reviews and store quality</h2>
      <p className="mt-2 text-sm leading-7">When Google Customer Reviews is offered after a confirmed order, Google receives your order reference, email address, delivery country and estimated delivery date to display its optional survey invitation. You choose whether to receive the survey. We do not send Google your product names, product identifiers, medical details, delivery address or payment information through this integration. The store-quality widget, when enabled on public discovery pages, may use Google cookies and collect aggregated widget views and clicks.</p>
      <p className="mt-2 text-sm leading-7">Read <a className="underline" href="https://policies.google.com/privacy" rel="noopener noreferrer" target="_blank">Google’s privacy policy</a> and manage advertising preferences through <a className="underline" href="https://myadcenter.google.com/" rel="noopener noreferrer" target="_blank">Google My Ad Center</a>. Declining a survey does not affect your order, pharmacy support or access to the website.</p>

      <h2 className="mt-8 text-xl font-semibold">Information we collect</h2>
      <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-7">
        <li><strong>Order details:</strong> name, phone number, email address, delivery address, area, order contents and the payment method you choose. We do not collect or store full card numbers on this website. If online card payment is offered and you choose it, Stripe collects card details on its hosted checkout page. We retain payment references, amounts, statuses and refund updates.</li>
        <li><strong>Account details:</strong> your verified email address, Google account identifier if you choose Google sign-in, saved addresses, saved products, communication choices and rewards balance.</li>
        <li><strong>Prescription and pharmacy review information:</strong> where an order requires pharmacist review, the information you or your prescriber provide to verify and dispense it safely.</li>
        <li><strong>Site and device information:</strong> pages viewed, searches, approximate area, browser type and a small amount of technical data used to keep the site secure and working.{preferences ? ' Optional site-usage measurement is separate and can be controlled on the site.' : ''}</li>
        <li><strong>Messages:</strong> the content of enquiries you send by phone, WhatsApp or email, and review content you submit for publication.</li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">How we use information</h2>
      <p className="mt-2 text-sm leading-7">We use information to take and deliver your order, verify prescriptions, calculate prices, VAT and delivery, provide customer support, manage returns and refunds, operate accounts, save lists and addresses, provide eligible rewards, prevent fraud and misuse, keep the site secure, and meet legal, tax and pharmacy-record obligations. With your separate optional consent, which is never pre-selected, we may send offers and health tips by email, offers on WhatsApp to the mobile number you agreed on, or product reminders. Each channel is a separate choice. Order, delivery and account messages are sent whatever you choose. You can change your choices at any time in your account, use the unsubscribe link in an email, or tap the stop button in a WhatsApp offer. If you change your mobile number, WhatsApp offers stop until you choose them again.</p>

      <h2 className="mt-8 text-xl font-semibold">Signing in and cookies</h2>
      <p className="mt-2 text-sm leading-7">An essential cookie keeps you signed in for up to thirty days. Signing out removes the current sign-in session. We also use essential storage for your cart, delivery area and security. {preferences ? 'Optional site-usage measurement and marketing preferences have separate controls and are not required to shop.' : 'Marketing preferences are separate and are not required to shop.'} Google sign-in is processed by Google under its own privacy policy; we do not receive your Google password.</p>

      <h2 className="mt-8 text-xl font-semibold">When we share information</h2>
      <p className="mt-2 text-sm leading-7">We share only what is needed with service providers who help us run the store, such as hosting, database, media delivery, email delivery, payment processing, location lookup and pharmacy operations. These providers process information for the services they supply. We may also share information when required by law, a regulator, a court or a pharmacy authority, or to protect the safety and rights of customers and the pharmacy. We do not sell your personal information.</p>

      <p className="mt-2 text-sm leading-7">If you choose online card payment, you provide billing and payment information directly to Stripe. Read <a href="https://stripe.com/privacy">Stripe’s privacy policy</a> for how Stripe handles that information.</p>

      {analytics ? <>
        <h2 className="mt-8 text-xl font-semibold">Shop analytics</h2>
        <p className="mt-2 text-sm leading-7">We use PostHog, an analytics service that stores data in the European Union, to understand how the shop is used and to improve it. If you allow analytics{cookieless ? ', and in the anonymous form described below if you do not' : ''}, your browser sends PostHog the address of the page you visit (without any search words or personal details), the website that referred you, campaign tags in the link you followed, device and browser details, page speed, the words you search for (only if you allow analytics), which result you open, campaign pages you view, cart and checkout steps, the reason a checkout was refused, order value, item count, payment method and a random purchase number that is not your order number, and whether you tapped our phone, WhatsApp or email links. It also sends the product name, category, brand and price, medicines included, when you view the product, open it from search or add it to your cart; for medicines and other products that are not plain general-sale goods this happens only if you allow analytics. If you allow analytics, it also receives error reports from your browser, records where you click repeatedly or on something that does not respond, and records a replay of how you move through the shop pages, with everything you type hidden; account, cart, checkout and saved-item pages are never recorded. PostHog receives your network address when your browser connects to it. It uses the address to estimate your approximate location, such as country and city; our account is set not to store the address itself.</p>
        <p className="mt-2 text-sm leading-7">We leave out search words that look like a phone number, email address or ID number; please do not type personal details into the search box. We do not send your name, contact details, delivery address, payment details or order number.</p>
        <p className="mt-2 text-sm leading-7">If you allow analytics, a random identifier is stored in your browser so that return visits can be recognised, and it is removed when you withdraw permission. {cookieless ? 'If you decline or have not chosen, nothing is stored on your device for analytics; PostHog counts visits using a privacy-preserving code calculated on its servers.' : 'If you decline or have not chosen, nothing is sent to PostHog.'} Your browser’s Do Not Track or Global Privacy Control setting turns analytics off completely. You can change your choice at any time in Cookie settings at the bottom of any page.</p>
        {google ? <p className="mt-2 text-sm leading-7">{consentMode === 'advanced' ? 'We also use Google Analytics,' : 'Only if you allow analytics, we also use Google Analytics,'} to understand which searches, advertisements and websites bring shoppers to us. If you allow analytics, Google receives the address of the page you visit (without search words), the website that referred you, campaign tags in the link you followed, device and browser details, the words you search for, which result position you open, campaign pages you view, that you viewed a product, added it to your cart or started checkout, the reason a checkout was refused (with the product name, category, brand and price for the products described above), order value, payment method and a random purchase number that is not your order number, and whether you tapped our phone, WhatsApp or email links. Google stores cookies in your browser, which are removed when you withdraw permission, receives your network address when your browser connects to it, and may store the information outside the United Arab Emirates. We have not enabled Google’s advertising features for this. {consentMode === 'advanced' ? 'If you decline or have not chosen, we use Google’s consent mode: Google receives a reduced signal with no cookies or other storage on your device. It carries the same page, referrer, campaign, device and shopping-step details, but leaves out the words you search for and the names of medicines and other products that are not plain general-sale goods. Google receives your network address and may use these signals to estimate overall totals; they are not linked to a Google profile.' : 'If you decline or have not chosen, nothing is sent to Google Analytics.'} Read <a className="underline" href="https://policies.google.com/privacy" rel="noopener noreferrer" target="_blank">Google’s privacy policy</a>.</p> : null}
        {metaPixel ? <p className="mt-2 text-sm leading-7">Only if you allow “Analytics and ads”, we also use the Meta Pixel, so that our advertising on Facebook and Instagram can reach people likely to shop with us and show shoppers products they looked at. Meta receives the address of the page you visit, but only for general pages such as the home page, offers and cart, for everyday retail categories such as skincare, hair, baby care and sports nutrition, and for general-sale products in those categories. For those products it also receives the catalogue number, quantity and price of what you view or add to your cart, and the page address includes the product’s name. It receives device and browser details and your network address, and learns when you start checkout and the value of a completed order with a random purchase number that is not your order number. It never receives medicines or their pages, search words, your name, contact details, delivery address or payment details. We also keep back health-related categories, brand pages, health guides and products whose names point to a health condition. Meta stores cookies in your browser, removed when you withdraw permission, and may store the information outside the United Arab Emirates. If you decline or have not chosen, or your browser sends Do Not Track or Global Privacy Control, nothing is sent to Meta. Read <a className="underline" href="https://www.facebook.com/privacy/policy/" rel="noopener noreferrer" target="_blank">Meta’s privacy policy</a>.</p> : null}
        {metaPixel && metaServer ? <p className="mt-2 text-sm leading-7">With the same permission, when you place an order our servers also tell Meta that a purchase happened, so that it is still counted if your browser blocks the pixel. That report contains only the order value and currency, the same random purchase number, the time, your network address and browser details, and Meta’s own browser identifiers. It contains no products, names, contact details, delivery address or payment details. We keep your network address with the report only until it is sent, and for at most a few days.</p> : null}
      </> : null}

      {orderSource ? <>
        <h2 className="mt-8 text-xl font-semibold">Where your order came from</h2>
        <p className="mt-2 text-sm leading-7">If you give permission when we ask, or in Cookie settings at the bottom of a page, we save with your order the source, medium and campaign name carried by the link you followed to our website, and the domain name of the website that referred you (not the page address). We use this to see which marketing leads to sales. It is kept as part of the order record for as long as the order is kept. We do not save the words you searched for, full web addresses or advertising identifiers for this purpose.</p>
        <p className="mt-2 text-sm leading-7">These details stay in your browser tab for up to 24 hours, or until you close it. Without your permission, or when your browser sends Do Not Track or Global Privacy Control, they are neither stored on your device nor saved with an order. Withdrawing permission removes them from your browser and stops them being added to later orders; to ask about orders already placed, contact us using the details below. Ordering works the same whichever you choose.</p>
      </> : null}

      <h2 className="mt-8 text-xl font-semibold">{usageReports ? 'Search improvement reports' : 'Product search'}</h2>
      {usageReports ? <p className="mt-2 text-sm leading-7">We count how many times pages, products and campaigns are viewed, searches are made and checkout steps are reached as daily totals on our own system. These totals hold no names, products, search words, network addresses or identifiers, store nothing on your device and are deleted after ninety days, so they do not depend on your choice; Do Not Track or Global Privacy Control turns them off. If you allow analytics, we also record on our own system your search phrases, result positions, product clicks, cart activity and anonymous purchase attribution, to improve search. Query text expires after seven days; anonymous event totals expire after thirty days. These reports do not include your name, contact details, account identifier or order number. Popular searches are shown only from approved vocabulary after at least ten searches. Search works when reporting is off. Your browser’s Do Not Track or Global Privacy Control preference disables all of this reporting, and withdrawing consent stops the search reports.</p> : null}
      <p className="mt-2 text-sm leading-7">Reviewed catalogue content and staff-approved search phrases may be processed by an embedding provider to improve product discovery. Shopper phrases await staff review before they are sent to the embedding provider. Search does not provide a diagnosis, treatment recommendation or medicine-equivalence decision.</p>
      <h2 className="mt-8 text-xl font-semibold">How long we keep information</h2>
      <p className="mt-2 text-sm leading-7">Order, prescription and financial records are kept for as long as required by applicable pharmacy, tax and consumer-protection rules. Account preferences and saved items are kept while your account is active. Records of your marketing choices (what you chose, when, through which screen and under which wording) and unsubscribes are kept so we can honour and demonstrate your choice. We delete or anonymise information when it is no longer needed, unless the law requires us to keep it.</p>

      <h2 className="mt-8 text-xl font-semibold">Security</h2>
      <p className="mt-2 text-sm leading-7">We use access controls, encrypted connections, server-side validation and limited staff permissions. No online service can be completely secure. Please use a strong, private sign-in method, do not share sign-in codes, and tell us promptly if you believe your account has been accessed without permission.</p>

      <h2 className="mt-8 text-xl font-semibold">Your choices and requests</h2>
      <p className="mt-2 text-sm leading-7">You can ask us for access to the personal information we hold about you, ask us to correct it, or ask us to delete information that we are not required to keep. You can also object to optional marketing or withdraw consent at any time. To make a request, contact us using the details below. We may need to verify your identity before acting. We will review each request and explain any legal record-retention requirement that applies.</p>

      <h2 className="mt-8 text-xl font-semibold">Children</h2>
      <p className="mt-2 text-sm leading-7">This store is intended for adults ordering pharmacy and everyday-care products. A parent or guardian should place an order for a child. We do not knowingly create accounts for children.</p>

      <h2 className="mt-8 text-xl font-semibold">Changes to this policy</h2>
      <p className="mt-2 text-sm leading-7">We may update this policy when our services or legal obligations change. The version on this page applies from its last-updated date. If a change is significant, we will take reasonable steps to make it clear on the site.</p>

      <h2 className="mt-8 text-xl font-semibold">Contact us</h2>
      <p className="mt-2 text-sm leading-7">{businessContact.name}, {businessContact.addressLocality}, United Arab Emirates. Phone <a href={`tel:${businessContact.telephone}`}>{businessContact.telephone}</a> or email <a href={`mailto:${businessContact.email}`}>{businessContact.email}</a>. Please do not send passwords, sign-in codes or full card numbers.</p>

      <div className="mt-8 flex flex-wrap gap-3 border-t pt-6">
        <Link className="button text-sm" href="/contact">Contact the pharmacy</Link>
        <Link className="button button-secondary text-sm" href={policyPaths.returns}>Returns policy</Link>
        <Link className="button button-secondary text-sm" href="/account">Back to your account</Link>
      </div>
    </article>
  </>;
}
