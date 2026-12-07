/** Shopper consent: the versions the server stamps, never values a browser supplies.
 *  Bump `customerTermsVersion` whenever the terms or privacy notice change materially; returning shoppers are re-stamped
 *  on their next sign-in, because the sign-in screen shows the clickwrap statement beside every continue button.
 *  Bump `marketingConsentVersion` whenever the wording of an opt-in changes, so the ledger shows which wording was agreed to. */
export const customerTermsVersion = 'terms-2026-10-25+privacy-2026-12-07';
export const marketingConsentVersion = 'marketing-2026-12-07';
export const consentSubjects = ['terms', 'email', 'whatsapp'] as const;
export type ConsentSubject = (typeof consentSubjects)[number];
export const consentSources = ['signin', 'signup', 'account', 'checkout', 'email-unsubscribe', 'whatsapp-reply', 'mobile-changed'] as const;
export type ConsentSource = (typeof consentSources)[number];

/** WhatsApp addresses a number as international digits without "+", as the Cloud API reports `from`.
 *  UAE local forms (05x…, 5x…) become 9715x…; returns null when the value cannot be a WhatsApp number. */
export function whatsappAddress(mobile: string): string | null {
  let digits = mobile.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660)).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^05\d{8}$/.test(digits)) digits = '971' + digits.slice(1);
  else if (/^5\d{8}$/.test(digits)) digits = '971' + digits;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
