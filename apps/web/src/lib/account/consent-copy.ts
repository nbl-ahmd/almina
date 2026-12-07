import type { Locale } from '../i18n';

/** Consent wording. The server records `marketingConsentVersion` from @almina/contracts with every choice: bump it whenever
 *  an opt-in's meaning changes here, so the ledger always shows which wording a shopper agreed to. */
const copy = {
  en: {
    clickwrapLead: 'By continuing, you agree to our ',
    terms: 'Terms of Service',
    clickwrapMiddle: ' and confirm you have read our ',
    privacy: 'Privacy Notice',
    clickwrapEnd: '.',
    optionalHeading: 'Offers and updates',
    optionalLead: 'Optional. Order and delivery updates are always sent, whatever you choose.',
    emailLabel: 'Email me offers and health tips',
    emailHelp: 'Member deals, new arrivals and seasonal health advice. A few emails a month, unsubscribe in one click.',
    whatsappLabel: 'Send me offers on WhatsApp',
    whatsappHelp: (mobile: string) => mobile ? `Flash deals and restock alerts to ${mobile}. Turn off anytime in your account.` : 'Flash deals and restock alerts to the mobile number above. Turn off anytime in your account.',
    whatsappNeedsMobile: 'Add your mobile number to get offers on WhatsApp.',
    whatsappRebind: 'Changing your mobile number turns WhatsApp offers off until you choose them again.',
    settingsEmailHelp: (email: string) => `Sent to ${email}. A few emails a month.`,
    settingsWhatsappHelp: (mobile: string) => `Sent to ${mobile}.`,
    settingsLead: 'Order, delivery and account messages are always sent. Choose which offers you’d like.',
    saved: 'Preferences saved.',
    saveFailed: 'Could not save your preference. Please try again.',
  },
  ar: {
    clickwrapLead: 'بالمتابعة، فإنك توافق على ',
    terms: 'شروط الخدمة',
    clickwrapMiddle: ' وتؤكد اطلاعك على ',
    privacy: 'إشعار الخصوصية',
    clickwrapEnd: '.',
    optionalHeading: 'العروض والتحديثات',
    optionalLead: 'اختياري. نرسل تحديثات الطلب والتوصيل دائماً مهما كان اختيارك.',
    emailLabel: 'أرسلوا لي العروض ونصائح صحية عبر البريد الإلكتروني',
    emailHelp: 'عروض الأعضاء والمنتجات الجديدة ونصائح صحية موسمية. بضع رسائل شهرياً، ويمكنك إلغاء الاشتراك بنقرة واحدة.',
    whatsappLabel: 'أرسلوا لي العروض عبر واتساب',
    whatsappHelp: (mobile: string) => mobile ? `عروض سريعة وتنبيهات توفر المنتجات إلى ${mobile}. يمكنك إيقافها في أي وقت من حسابك.` : 'عروض سريعة وتنبيهات توفر المنتجات إلى رقم الهاتف أعلاه. يمكنك إيقافها في أي وقت من حسابك.',
    whatsappNeedsMobile: 'أضف رقم هاتفك لتلقي العروض عبر واتساب.',
    whatsappRebind: 'تغيير رقم هاتفك يوقف عروض واتساب حتى تختارها مجدداً.',
    settingsEmailHelp: (email: string) => `تُرسل إلى ${email}. بضع رسائل شهرياً.`,
    settingsWhatsappHelp: (mobile: string) => `تُرسل إلى ${mobile}.`,
    settingsLead: 'نرسل دائماً رسائل الطلب والتوصيل والحساب. اختر العروض التي تريدها.',
    saved: 'تم حفظ تفضيلاتك.',
    saveFailed: 'تعذّر حفظ تفضيلك. حاول مرة أخرى.',
  },
} as const;
export const consentCopy = (locale: Locale) => copy[locale === 'ar' ? 'ar' : 'en'];
