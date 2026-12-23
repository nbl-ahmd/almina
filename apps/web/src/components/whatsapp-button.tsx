import { getLocale } from '../lib/server/i18n';
import { getPharmacyProfile } from '../lib/server/growth';
import { whatsappLink } from '../lib/storefront/contact';

/** Floating "chat on WhatsApp" link for the homepage. A plain link: no script, and it works when the profile cannot be read. */
export async function WhatsAppButton() {
  const [locale, profile] = await Promise.all([getLocale(), getPharmacyProfile().catch(() => null)]);
  const ar = locale === 'ar';
  const href = whatsappLink(profile, ar ? 'مرحباً صيدلية الميناء! أود الاستفسار عن منتجاتكم.' : "Hi Al Mina Pharmacy! I'd like to make an inquiry about your products.");
  return <a className="qc-whatsapp" href={href} target="_blank" rel="noopener noreferrer" aria-label={ar ? 'تواصل معنا عبر واتساب (يفتح في نافذة جديدة)' : 'Chat with us on WhatsApp (opens in a new tab)'}>
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.91 11.91 0 0 0 12.05 0C5.49 0 .15 5.34.15 11.9c0 2.1.55 4.15 1.6 5.96L.05 24l6.28-1.65a11.9 11.9 0 0 0 5.7 1.45h.01C18.6 23.8 23.95 18.46 23.95 11.9c0-3.18-1.24-6.17-3.43-8.42ZM12.05 21.8a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.73.98 1-3.63-.24-.38a9.87 9.87 0 0 1-1.53-5.28c0-5.45 4.44-9.88 9.9-9.88a9.8 9.8 0 0 1 7 2.9 9.82 9.82 0 0 1 2.9 7c0 5.45-4.44 9.88-9.91 9.88Zm5.42-7.4c-.3-.15-1.76-.87-2.03-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.9-.8-1.5-1.78-1.68-2.08-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.59-.49-.51-.67-.52h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.87 1.22 3.07c.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.62.72.23 1.37.2 1.89.12.57-.08 1.76-.72 2-1.41.25-.7.25-1.3.18-1.42-.08-.12-.28-.2-.57-.34Z" /></svg>
  </a>;
}
