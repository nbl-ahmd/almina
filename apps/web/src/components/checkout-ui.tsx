'use client';
import { CheckIcon } from './storefront-icons';
import { Art, type ArtName } from './storefront-art';
import { ShieldCheckIcon } from './storefront-icons';
import { t, type Locale } from '../lib/i18n';

export function CheckoutProgress({ stage, locale }: { stage: 'details' | 'payment' | 'complete'; locale: Locale }) {
  const active = ['details', 'payment', 'complete'].indexOf(stage);
  const labels = locale === 'ar' ? ['التوصيل', 'الدفع', 'التأكيد'] : ['Delivery', 'Payment', 'Confirmed'];
  return <ol className="checkout-progress" aria-label={locale === 'ar' ? 'مراحل إتمام الطلب' : 'Checkout progress'}>{labels.map((label, index) => <li key={label} aria-current={index === active ? 'step' : undefined} data-complete={index < active}>
    <span className="checkout-step-number" aria-hidden="true">{index < active ? <CheckIcon className="size-4" /> : index + 1}</span><span>{label}</span>
  </li>)}</ol>;
}

export function PaymentChoices({ locale, value, online, testMode, legacyCard, onChange }: {
  locale: Locale; value: string; online: boolean; testMode: boolean; legacyCard: boolean; onChange: (value: string) => void;
}) {
  const ar = locale === 'ar';
  const choices = [
    { value: 'cash', title: t(locale, 'checkoutCash'), description: ar ? 'ادفع نقداً عند وصول طلبك.' : 'Pay when your order arrives.', art: 'cash' as ArtName },
    ...(online ? [{ value: 'stripe', title: t(locale, 'checkoutCreditDebitCard'), description: testMode ? (ar ? 'وضع الاختبار — لا تُحصّل أموال حقيقية.' : 'Test mode — no real charge.') : (ar ? 'أكمل الدفع في صفحة الدفع الآمن.' : 'Continue to secure payment.'), art: 'card' as ArtName }] : []),
    ...(legacyCard ? [{ value: 'card', title: t(locale, 'checkoutCard'), description: ar ? 'طريقة الدفع المحفوظة لهذا الطلب.' : 'Saved payment method for this order.', art: 'card' as ArtName }] : []),
  ];
  return <fieldset className="m-0 min-w-0 border-0 p-0"><legend className="mb-4 text-lg font-semibold">{t(locale, 'checkoutPaymentMethod')}</legend><div className="checkout-payment-choices">{choices.map(choice => <label key={choice.value} className="checkout-payment-choice" data-selected={value === choice.value}>
      <input type="radio" name="payment" value={choice.value} checked={value === choice.value} onChange={() => onChange(choice.value)} />
      <Art name={choice.art} size={56} className="checkout-payment-icon" /><span className="checkout-payment-text"><strong>{choice.title}</strong><small>{choice.description}</small></span>
      <span className="checkout-radio-mark" aria-hidden="true">{value === choice.value ? <CheckIcon className="size-3.5" /> : null}</span>
    </label>)}</div></fieldset>;
}

export function SecureCheckoutLabel({ locale }: { locale: Locale }) {
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium"><ShieldCheckIcon className="size-5" aria-hidden="true" />{locale === 'ar' ? 'إتمام الطلب بأمان' : 'Secure checkout'}</span>;
}

/** Zomato "Order placed": a green disc whose tick draws itself once. Reduced motion shows it complete. */
export function ConfirmationMark() {
  return <span className="confirm-mark" aria-hidden="true"><svg viewBox="0 0 56 56" focusable="false"><circle cx="28" cy="28" r="28" /><path d="M17 29.5l7.5 7.5L40 21" /></svg></span>;
}
