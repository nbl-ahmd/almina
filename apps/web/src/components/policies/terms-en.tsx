import Link from '../app-link';
import { businessContact, policyPaths } from '../../lib/policies';
import { EmailLink, PhoneLink, type PolicyContent } from './policy-document';

export function termsEnglish(): PolicyContent { return {
  title: 'Terms of service',
  intro: <>These terms apply when you use this website or place an order with Al Mina Pharmacy in {businessContact.addressLocality}, United Arab Emirates. By ordering, you agree to these terms, our <Link href={policyPaths.returns}>returns policy</Link>, our <Link href={policyPaths.shipping}>delivery policy</Link> and our <Link href={policyPaths.privacy}>privacy policy</Link>.</>,
  sections: [
    { id: 'about', title: 'About us', body: <>
      <p>This website is operated by {businessContact.name}, a pharmacy in {businessContact.addressLocality}, United Arab Emirates. You can reach us on <PhoneLink /> or <EmailLink />.</p>
    </> },
    { id: 'health-advice', title: 'Product information and health advice', body: <>
      <p>Product descriptions, images, ingredients and directions are provided for general information. They are not a diagnosis or a substitute for advice from a doctor or pharmacist. Always read the packaging and directions before use, check for allergies, and ask the pharmacy if you are unsure. Prescription medicines are dispensed only after a valid prescription and pharmacist review. Do not use this website for urgent medical care; contact emergency services when needed.</p>
    </> },
    { id: 'orders', title: 'Orders and availability', body: <>
      <p>An order is an offer to buy. It is accepted only after the pharmacy confirms it. All orders are subject to product availability, stock checks, delivery serviceability, minimum order rules, prescription verification and pharmacy review. We may cancel and refund an order if an item is unavailable, the price or stock was displayed incorrectly, the order cannot be delivered safely, or we suspect misuse. If we cancel, we will contact you using the details provided.</p>
    </> },
    { id: 'prices', title: 'Prices, VAT and delivery', body: <>
      <p>Prices are shown in United Arab Emirates dirhams (AED). Where a product is marked as VAT-applicable, VAT is included or added according to the policy displayed at checkout. Delivery charges depend on the delivery address and are shown before you confirm the order. The server recalculates product prices, stock, VAT, discounts and the delivery fee when you review and place the order; the checkout total is the authoritative amount. We do not accept a price that was tampered with on the client.</p>
    </> },
    { id: 'payment', title: 'Payment', body: <>
      <p>Available payment methods are shown at checkout. Where cash or card payment on delivery is offered, the amount is due when the order is delivered. We do not store full card numbers on this website. Vouchers and rewards are subject to the terms shown with the offer and to minimum-spend, expiry and eligibility rules.</p>
    </> },
    { id: 'delivery', title: 'Delivery and returns', body: <>
      <p>Delivery is provided under our <Link href={policyPaths.shipping}>delivery and shipping policy</Link>. Returns, exchanges and refunds are provided under our <Link href={policyPaths.returns}>returns and refunds policy</Link>. Safety rules may prevent us from accepting a return of a medicine or an opened health product.</p>
    </> },
    { id: 'account', title: 'Your account', body: <>
      <p>You are responsible for the accuracy of the details you provide and for keeping your sign-in method secure. Do not share sign-in codes. Tell us promptly if you believe someone else has accessed your account. We may suspend an account that is used for fraudulent orders, abuse, scraping or activity that harms the service or other customers.</p>
    </> },
    { id: 'website-use', title: 'Website use and content', body: <>
      <p>The website, brand, photographs, copy and design are owned by us or used with permission. You may browse and shop for personal use. You may not scrape, copy, resell or misuse the catalog, interfere with security features, attempt unauthorized access, or use automated tools in a way that degrades the service. Product and brand names belong to their respective owners.</p>
    </> },
    { id: 'liability', title: 'Limitation of liability', body: <>
      <p>We take care to keep product, price and availability information accurate, but errors can occur. To the extent permitted by law, we are not liable for indirect or consequential loss arising from use of the website. Nothing in these terms excludes or limits liability that cannot be excluded under UAE law, including liability for death or personal injury caused by negligence, fraud, or your statutory consumer rights.</p>
    </> },
    { id: 'law', title: 'Changes and governing law', body: <>
      <p>We may update these terms when our service or legal requirements change. The version published on this page applies from its last-updated date. These terms are governed by the laws of the United Arab Emirates, and disputes are subject to the courts of {businessContact.addressLocality}, without affecting any mandatory consumer protection rights.</p>
    </> },
  ],
  actions: <>
      <Link className="button" href="/contact">Contact the pharmacy</Link>
      <Link className="button button-secondary" href={policyPaths.privacy}>Privacy policy</Link>
  </>,
}; }
