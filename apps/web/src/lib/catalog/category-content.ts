/** Product-selection guidance, never generated treatment advice. Each entry: a name pattern, the notes in English and
 *  Arabic, and related searches as [English search words, Arabic label]. Product names are English, so both languages
 *  search with the English words. */
type Copy = [RegExp, string, string, [string, string][]];
const categoryCopy: Copy[] = [
  [/skin|cosmetic/i, 'Compare cleansers, moisturisers and care products by texture, pack size and the information on their labels. Product pages show available ingredients and usage details where supplied. Check the exact product and directions rather than assuming products from the same range are interchangeable.',
    'قارن بين المنظفات والمرطبات ومنتجات العناية حسب القوام وحجم العبوة والمعلومات المدونة على الملصق. تعرض صفحات المنتجات المكونات وطريقة الاستخدام عند توفرها. تحقق من المنتج وتعليماته بدقة ولا تفترض أن منتجات المجموعة نفسها بديلة عن بعضها.',
    [['Cleanser', 'منظف'], ['Moisturiser', 'مرطب'], ['Sunscreen', 'واقي شمس']]],
  [/baby|feeding/i, 'Find feeding and baby care essentials by age guidance, size and pack information. Check the manufacturer’s instructions and compatibility before purchasing feeding accessories. Ask the pharmacy if the details you need are missing.',
    'ابحث عن مستلزمات التغذية والعناية بالطفل حسب العمر الموصى به والحجم ومعلومات العبوة. تحقق من تعليمات الشركة المصنعة والتوافق قبل شراء ملحقات الرضاعة. اسأل الصيدلية إذا لم تجد التفاصيل التي تحتاجها.',
    [['Baby wash', 'غسول الأطفال'], ['Feeding', 'الرضاعة'], ['Wipes', 'مناديل']]],
  [/oral/i, 'Explore oral care by product format, pack size and manufacturer guidance. Compare toothbrushes and daily care products, and check age suitability and usage instructions on the product page or packaging.',
    'تصفح منتجات العناية بالفم حسب النوع وحجم العبوة وإرشادات الشركة المصنعة. قارن بين فرش الأسنان ومنتجات العناية اليومية، وتحقق من ملاءمة العمر وطريقة الاستخدام في صفحة المنتج أو على العبوة.',
    [['Toothbrush', 'فرشاة أسنان'], ['Toothpaste', 'معجون أسنان'], ['Floss', 'خيط أسنان']]],
  [/hair/i, 'Compare hair care by format, bottle size and manufacturer directions. Read each product’s ingredients and warnings where available, especially if you already know you are sensitive to a particular ingredient.',
    'قارن بين منتجات العناية بالشعر حسب النوع وحجم العبوة وتعليمات الشركة المصنعة. اقرأ مكونات كل منتج وتحذيراته عند توفرها، خاصة إذا كنت تعلم أنك تتحسس من مكوّن معين.',
    [['Shampoo', 'شامبو'], ['Conditioner', 'بلسم']]],
  [/first|medical/i, 'Compare supplies by dimensions, material, pack quantity and intended use stated by the manufacturer. Check compatibility and the exact specification before ordering. Contact the pharmacy if you need a detail that is not listed.',
    'قارن بين المستلزمات حسب القياسات والمادة وعدد القطع والاستخدام الذي تحدده الشركة المصنعة. تحقق من التوافق والمواصفات الدقيقة قبل الطلب. تواصل مع الصيدلية إذا احتجت إلى معلومة غير مذكورة.',
    [['Plaster', 'لاصق طبي'], ['Thermometer', 'ميزان حرارة'], ['Gauze', 'شاش']]],
  [/general|personal|nail|deodorant/i, 'Shop everyday care by size, format and pack quantity. Check the product details to understand exactly what is included, then compare the current AED price and availability before adding it to your cart.',
    'تسوق منتجات العناية اليومية حسب الحجم والنوع وعدد القطع. راجع تفاصيل المنتج لمعرفة محتوياته بدقة، ثم قارن السعر الحالي بالدرهم ومدى التوفر قبل إضافته إلى السلة.',
    [['Soap', 'صابون'], ['Lotion', 'لوشن'], ['Care', 'عناية']]],
];
const fallback = {
  en: 'Compare products using the current price, pack size and information provided on each product page. Contact Al Mina Pharmacy if you need help confirming a specification before ordering.',
  ar: 'قارن بين المنتجات حسب السعر الحالي وحجم العبوة والمعلومات المذكورة في صفحة كل منتج. تواصل مع صيدلية الميناء إذا احتجت إلى تأكيد مواصفة قبل الطلب.',
};
/** `name` is the English category name and chooses the notes; `shown` is the name in the shopper's language. */
export function categoryContent(name: string, locale: 'en' | 'ar' = 'en', shown: string = name) {
  const match = categoryCopy.find(([pattern]) => pattern.test(name)), ar = locale === 'ar', subject = name.toLowerCase();
  return {
    description: ar ? `تصفح ${shown} في صيدلية الميناء برأس الخيمة. قارن الأسعار الحالية وأحجام العبوات والتوفر.`
      : `Explore ${subject} at Al Mina Pharmacy, Ras Al Khaimah, with UAE delivery. Compare current prices and pack sizes.`,
    body: (ar ? match?.[2] : match?.[1]) ?? fallback[locale],
    topics: (match?.[3] ?? []).map(([q, label]) => ({ q, label: ar ? label : q })),
    faqs: ar ? [
      { question: `كيف أختار من منتجات ${shown}؟`, answer: 'راجع تفاصيل العبوة وتعليمات الشركة المصنعة والتوفر الحالي. إذا كانت معلومة مهمة غير متوفرة، اسأل الصيدلية قبل الطلب.' },
      { question: 'متى تظهر رسوم التوصيل؟', answer: 'أدخل عنوان التوصيل عند إتمام الطلب لمراجعة رسوم التوصيل والإجمالي النهائي قبل تأكيد الطلب.' },
    ] : [
      { question: `How do I choose from the ${subject} range?`, answer: 'Check the product’s pack details, manufacturer instructions and current availability. If an important detail is missing, ask the pharmacy before ordering.' },
      { question: 'When will I see the delivery charge?', answer: 'Enter your delivery address at checkout to review the delivery charge and final total before placing an order.' },
    ],
  };
}
