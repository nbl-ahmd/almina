import type { Locale } from '../i18n';

/** Shown by every consent control while orders record their marketing source. It must stay true to the privacy page. */
export function orderSourceCopy(locale: Locale) {
  return locale === 'ar'
    ? 'إذا سمحت، نحفظ أيضاً مع الطلب الذي تقدّمه خلال هذه الزيارة وسوم الحملة في الرابط الذي اتبعته واسم الموقع الذي أحالك إلينا، لنعرف الحملات التي تؤدي إلى مبيعات.'
    : 'If you allow this, the campaign tags in the link you followed and the website that sent you here are also saved with an order you place during this visit, so we can see which campaigns lead to sales.';
}

/** Shopper-facing wording for the cookie choice, shared by the first-visit popup and the footer's Cookie settings.
 *  It must stay true to `policy.ts` and the privacy page, which is where the analytics provider is named. */
/** `ads`: the Meta Pixel is configured, so the same permission also covers measuring adverts and both must be named. */
/** `googlePings`: GA4 runs in advanced consent mode, so a refusal still sends Google cookieless pings. */
export function consentCopy(locale: Locale, cookieless: boolean, searchReports = false, googlePings = false, ads = false) {
  const t = (en: string, ar: string) => locale === 'ar' ? ar : en;
  /** While the shop's own search reports are on, the one analytics permission covers them too. */
  const searches = searchReports ? t('We also keep the words you search for seven days on our own system, to improve search.',
    'كما نحتفظ بكلمات بحثك سبعة أيام في نظامنا الخاص لتحسين البحث.') : '';
  return {
    region: t('Cookie consent', 'الموافقة على ملفات تعريف الارتباط'),
    title: t('Your privacy matters', 'خصوصيتك تهمنا'),
    searches,
    /** The popup's one short sentence. Everything else it used to say is under Customize. */
    short: ads ? t('Essential cookies keep the shop running. If you agree, we also use analytics and measure our ads.',
      'ملفات تعريف الارتباط الأساسية تُبقي المتجر يعمل. وبموافقتك نستخدم أيضاً التحليلات ونقيس أداء إعلاناتنا.')
      : t('Essential cookies keep the shop running. If you agree, we also use analytics to improve it.',
        'ملفات تعريف الارتباط الأساسية تُبقي المتجر يعمل. وبموافقتك نستخدم أيضاً التحليلات لتحسينه.'),
    /** The one-row version on phones, where the full sentence hid the price and the Add button. The rest is one tap away, under Details. */
    brief: ads ? t('OK to use analytics and ad cookies?', 'هل تسمح بقياس الزيارات والإعلانات؟') : t('OK to use analytics cookies?', 'هل تسمح بقياس الزيارات؟'),
    details: t('Details', 'التفاصيل'),
    acceptBrief: t('Accept', 'قبول'),
    rejectBrief: t('Reject', 'رفض'),
    ads: ads ? t('The same permission lets Meta (Facebook and Instagram) show our ads to people likely to shop with us and count the sales they bring. Meta never receives medicines, search words or contact details.',
      'ويتيح الإذن نفسه لشركة Meta (فيسبوك وإنستغرام) عرض إعلاناتنا لمن يُحتمل أن يتسوقوا لدينا وإحصاء المبيعات الناتجة عنها. لا تتلقى Meta الأدوية أو كلمات البحث أو بيانات الاتصال إطلاقاً.') : '',
    body: [t('We use essential cookies to make Al Mina Pharmacy work properly. With your permission, we also use analytics to understand how visitors use our website and improve your shopping experience.',
      'نستخدم ملفات تعريف الارتباط الأساسية ليعمل موقع صيدلية الميناء بشكل صحيح. وبإذنك نستخدم أيضاً التحليلات لفهم كيفية استخدام الزوار لموقعنا وتحسين تجربة التسوق.'), searches].filter(Boolean).join(' '),
    never: t('We don’t use analytics to collect your prescription documents, contact details or card details.', 'لا نستخدم التحليلات لجمع وثائق وصفاتك الطبية أو بيانات الاتصال بك أو بيانات بطاقتك.'),
    /** Only while anonymous counting (PostHog's, Google's cookieless pings or the shop's own daily totals) is on: what happens without permission. */
    anonymous: cookieless || googlePings || searchReports ? t('If you reject or don’t choose, we still count visits, shopping steps and page faults anonymously, storing nothing on your device.',
      'إذا رفضت أو لم تختر، نحصي الزيارات وخطوات التسوق وأعطال الصفحات دون هوية ودون تخزين أي شيء على جهازك.') : '',
    change: t('You can change your choice anytime in Cookie settings.', 'يمكنك تغيير اختيارك في أي وقت من «إعدادات ملفات تعريف الارتباط».'),
    accept: t('Accept all', 'قبول الكل'),
    reject: t('Reject optional', 'رفض الاختيارية'),
    customize: t('Customize', 'تخصيص'),
    save: t('Save my choices', 'حفظ اختياراتي'),
    essential: t('Essential', 'الأساسية'),
    always: t('Always active', 'مفعّلة دائماً'),
    essentialDetail: t('Needed for your cart, sign-in, delivery area and security.', 'ضرورية للسلة وتسجيل الدخول ومنطقة التوصيل والأمان.'),
    analytics: ads ? t('Analytics and ads', 'التحليلات والإعلانات') : t('Analytics', 'التحليلات'),
    analyticsDetail: [t('Shows us which pages, products, searches and checkout steps work. Our analytics providers receive product names (medicines included) and the words you search, error reports, and a replay of how you move through the shop pages with everything you type hidden. Account, cart and checkout pages are never recorded, and they never receive your contact details.',
      'تبيّن لنا الصفحات والمنتجات وعمليات البحث وخطوات الشراء المفيدة. يتلقى مزودو التحليلات أسماء المنتجات (بما فيها الأدوية) وكلمات بحثك وتقارير الأخطاء وتسجيلاً لتنقلك بين صفحات المتجر مع إخفاء كل ما تكتبه. لا تُسجَّل صفحات الحساب والسلة والدفع إطلاقاً، ولا يتلقون بيانات الاتصال بك.'), searches].filter(Boolean).join(' '),
    settings: t('Cookie settings', 'إعدادات ملفات تعريف الارتباط'),
    privacy: t('Privacy Policy', 'سياسة الخصوصية'),
    failed: t('Your choice could not be saved.', 'تعذر حفظ اختيارك.'),
  };
}
