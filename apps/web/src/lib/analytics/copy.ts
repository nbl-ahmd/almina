import type { Locale } from '../i18n';

/** Shown by every consent control while orders record their marketing source. It must stay true to the privacy page. */
export function orderSourceCopy(locale: Locale) {
  return locale === 'ar'
    ? 'إذا سمحت، نحفظ أيضاً مع الطلب الذي تقدّمه خلال هذه الزيارة وسوم الحملة في الرابط الذي اتبعته واسم الموقع الذي أحالك إلينا، لنعرف الحملات التي تؤدي إلى مبيعات.'
    : 'If you allow this, the campaign tags in the link you followed and the website that sent you here are also saved with an order you place during this visit, so we can see which campaigns lead to sales.';
}

/** Shopper-facing wording for the cookie choice, shared by the first-visit popup and the footer's Cookie settings.
 *  It must stay true to `policy.ts` and the privacy page, which is where the analytics provider is named. */
export function consentCopy(locale: Locale, cookieless: boolean) {
  const t = (en: string, ar: string) => locale === 'ar' ? ar : en;
  return {
    region: t('Cookie consent', 'الموافقة على ملفات تعريف الارتباط'),
    title: t('Your privacy matters', 'خصوصيتك تهمنا'),
    body: t('We use essential cookies to make Al Mina Pharmacy work properly. With your permission, we also use analytics to understand how visitors use our website and improve your shopping experience.',
      'نستخدم ملفات تعريف الارتباط الأساسية ليعمل موقع صيدلية المينة بشكل صحيح. وبإذنك نستخدم أيضاً التحليلات لفهم كيفية استخدام الزوار لموقعنا وتحسين تجربة التسوق.'),
    never: t('We don’t use analytics to collect your prescription details or card details.', 'لا نستخدم التحليلات لجمع تفاصيل وصفاتك الطبية أو بيانات بطاقتك.'),
    /** Only while anonymous counting is on: what happens without permission. */
    anonymous: cookieless ? t('If you reject or don’t choose, we still count visits and shopping steps anonymously, storing nothing on your device.',
      'إذا رفضت أو لم تختر، نحصي الزيارات وخطوات التسوق دون هوية ودون تخزين أي شيء على جهازك.') : '',
    change: t('You can change your choice anytime in Cookie settings.', 'يمكنك تغيير اختيارك في أي وقت من «إعدادات ملفات تعريف الارتباط».'),
    accept: t('Accept all', 'قبول الكل'),
    reject: t('Reject optional', 'رفض الاختيارية'),
    customize: t('Customize', 'تخصيص'),
    save: t('Save my choices', 'حفظ اختياراتي'),
    essential: t('Essential', 'الأساسية'),
    always: t('Always active', 'مفعّلة دائماً'),
    essentialDetail: t('Needed for your cart, sign-in, delivery area and security.', 'ضرورية للسلة وتسجيل الدخول ومنطقة التوصيل والأمان.'),
    analytics: t('Analytics', 'التحليلات'),
    analyticsDetail: t('Shows us which pages, everyday products and checkout steps work. Medicine names, search words and your contact details are never included.',
      'تبيّن لنا الصفحات والمنتجات اليومية وخطوات الشراء المفيدة. لا تتضمن أبداً أسماء الأدوية أو كلمات البحث أو بيانات الاتصال بك.'),
    settings: t('Cookie settings', 'إعدادات ملفات تعريف الارتباط'),
    privacy: t('Privacy Policy', 'سياسة الخصوصية'),
    failed: t('Your choice could not be saved.', 'تعذر حفظ اختيارك.'),
  };
}
