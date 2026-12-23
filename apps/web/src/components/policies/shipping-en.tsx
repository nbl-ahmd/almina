import Link from '../app-link';
import { deliveryEstimate, formatAedMinor, policyPaths, type ShippingPolicy } from '../../lib/policies';
import { DeliveryFees } from './delivery-fees-table';
import { EmailLink, PhoneLink, type PolicyContent } from './policy-document';

export function shippingEnglish(policy: ShippingPolicy | null): PolicyContent { return {
  title: 'Delivery and shipping',
  intro: <>We deliver pharmacy and everyday-care orders in the United Arab Emirates where our delivery service is available. The checkout confirms the charge and final total for your address before you place an order.</>,
  sections: [
    { id: 'areas', title: 'Where we deliver', body: <>
      <p>Delivery availability depends on your emirate and area. Enter your delivery address at checkout to confirm service. If your area is not serviceable, checkout will not accept the order; you can also contact the pharmacy for help.</p>
    </> },
    { id: 'charges', title: 'Current delivery charges', body: <>
      {policy ? <>
        <p>The table below is read from the same delivery policy used by checkout. Charges are in AED and may change; the checkout total is always authoritative.</p>
        <DeliveryFees policy={policy} locale="en" />
        <p>Minimum order value: <strong>{formatAedMinor(policy.minimumOrderMinor)}</strong>. Prices include {policy.vatMode === 'inclusive' ? `${policy.vatRateBps / 100}% VAT` : `${policy.vatRateBps / 100}% VAT added at checkout`} where applicable. Your final order total, including any delivery charges, is confirmed at checkout.</p>
      </> : <p>The live delivery fee table is temporarily unavailable. Delivery charges are confirmed at checkout based on your emirate, or you can contact the pharmacy for a current quote.</p>}
    </> },
    { id: 'timing', title: 'Order handling and delivery time', body: <>
      <p>Orders are prepared during pharmacy opening hours after stock and prescription checks, within {deliveryEstimate.handlingDays.max} business day. Delivery is estimated within {deliveryEstimate.transitDays.max} business days, and most Ras Al Khaimah deliveries arrive on the same or next day. These are estimates, not guaranteed times; the pharmacy will contact you if an order is delayed. Someone should be available to receive the order and show the order confirmation if asked.</p>
    </> },
    { id: 'payment', title: 'Payment', body: <>
      <p>Pay by credit or debit card, or choose cash on delivery. Available payment methods are shown at checkout. Card details are handled securely by our payment provider; we do not collect or store full card numbers. Review your final total, including VAT and any delivery charges, before confirming your order.</p>
    </> },
    { id: 'restricted', title: 'Restricted and prescription items', body: <>
      <p>Prescription medicines are supplied only against a valid prescription that our pharmacist can verify. Some health products may be unavailable for delivery, require an age or identity check, or need pharmacist advice. We may contact you before dispatch and cancel or refund an order that cannot be supplied safely.</p>
    </> },
    { id: 'failed-delivery', title: 'Failed delivery', body: <>
      <p>Please check that your phone number, emirate, area and street address are correct. If we cannot reach you or deliver to the address, the order may be returned to the pharmacy. Contact us to arrange a new delivery; an additional delivery charge may apply.</p>
    </> },
    { id: 'questions', title: 'Questions', body: <>
      <p>Call <PhoneLink /> or email <EmailLink /> for delivery help. Read our <Link href={policyPaths.returns}>returns and refunds policy</Link> for information about returning an item.</p>
    </> },
  ],
  actions: <>
      <Link className="button" href="/contact#delivery">Ask about delivery</Link>
      <Link className="button button-secondary" href="/products">Browse products</Link>
  </>,
}; }
