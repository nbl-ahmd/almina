import Link from '../app-link';
import { businessContact, merchantReturns, policyPaths } from '../../lib/policies';
import { EmailLink, PhoneLink, type PolicyContent } from './policy-document';

export function returnsEnglish(): PolicyContent { return {
  title: 'Returns and refunds',
  intro: <>This policy explains when an item ordered from this website can be returned, exchanged or refunded. Your rights under applicable UAE consumer protection law are not limited by this policy.</>,
  sections: [
    { id: 'before-you-order', title: 'Before you order', body: <>
      <p>Check the product name, strength, pack size, directions and ingredients on the product page. If you are unsure whether a product is right for you, contact the pharmacy before ordering. Prescription items require a valid prescription and are dispensed only after pharmacist review.</p>
    </> },
    { id: 'returnable', title: 'What can be returned', body: <>
      <p>Unopened, non-medicine products in their original sealed packaging may be returned or exchanged within {merchantReturns.days} days of delivery when you have proof of purchase. The item must be unused, undamaged and resaleable. Delivery charges are not refunded for a change of mind, and the cost of returning the item to the pharmacy is your responsibility unless the return is caused by our error.</p>
    </> },
    { id: 'not-returnable', title: 'What cannot be returned', body: <>
      <ul>
        <li>Medicines, prescription items and pharmacy-only products once dispensed or handed over.</li>
        <li>Opened or unsealed supplements, baby formula and food, cosmetics, skincare and personal-care products.</li>
        <li>Products that need temperature control, or items marked as final sale or non-returnable on the product page.</li>
        <li>Products that have been used, damaged after delivery, or are missing their packaging, seals or instructions.</li>
      </ul>
      <p>These exclusions protect patient safety and follow the rules that apply to medicines and health products in the UAE.</p>
    </> },
    { id: 'damaged', title: 'Damaged, wrong or expired items', body: <>
      <p>Contact us within 48 hours of delivery with your order number, a photo of the item and a photo of the packaging. If we sent the wrong item, or it arrived damaged or expired, we will arrange a replacement or refund, including any delivery charge you paid for that item.</p>
    </> },
    { id: 'cancelling', title: 'Cancelling an order', body: <>
      <p>You can ask us to cancel an order before it is dispatched. Contact the pharmacy as soon as possible. If the order has already left the pharmacy, please follow the return steps below. We may cancel and refund an order when an item is unavailable, a prescription cannot be verified, the delivery address is outside our service area, or a pricing or stock error is found before dispatch.</p>
    </> },
    { id: 'start-a-return', title: 'How to start a return', body: <>
      <ol>
        <li>Contact Al Mina Pharmacy on <PhoneLink /> or <EmailLink />. Include your order number and the item you want to return.</li>
        <li>Wait for our team to confirm that the item is eligible. Please do not send medicines back without confirmation.</li>
        <li>Return the item to the agreed Al Mina branch in {businessContact.addressLocality}, or follow the collection arrangement our team confirms.</li>
        <li>We inspect the item and confirm the outcome. Approved refunds are issued to the original payment method, or by cash or bank transfer for cash-on-delivery orders.</li>
      </ol>
      <p>Approved refunds are usually processed within 5–10 business days after inspection. Your bank or card issuer may need additional time to show the credit.</p>
    </> },
    { id: 'delivery-charges', title: 'Delivery charges', body: <>
      <p>The original delivery charge is refunded when the return is caused by our error. For a change of mind, the original delivery charge is not refunded. See our <Link href={policyPaths.shipping}>delivery and shipping policy</Link> for current charges.</p>
    </> },
    { id: 'questions', title: 'Questions', body: <>
      <p>If anything about your order is unclear, contact the pharmacy before opening or using the product. Our team will help you find the right next step.</p>
    </> },
  ],
  actions: <>
      <Link className="button" href="/contact">Contact the pharmacy</Link>
      <Link className="button button-secondary" href={policyPaths.terms}>Read the terms of service</Link>
  </>,
}; }
