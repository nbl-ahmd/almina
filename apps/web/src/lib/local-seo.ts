/**
 * Owner-confirmed local facts for the four Al Mina branches and the Ras Al Khaimah areas the pharmacy serves.
 *
 * Source: the four Google Business Profile links the owner supplied on 7 December 2026 (feature IDs read from the
 * public Maps pages; see docs/seo/local/gbp-branches.md). Google shows three of the branches under other trade names;
 * the owner confirmed on that date that all four are Al Mina branches, and that the website should match Google's phone numbers.
 *
 * Rules kept here:
 * - `listedName` is the name on the Google profile and on the signage. It is the schema `name`, so name, address and
 *   phone agree everywhere (NAP consistency). The page says plainly that the branch is part of Al Mina Pharmacy.
 * - No rating is copied from Google; self-serving review markup is not eligible for rich results.
 * - Opening hours are not published here: Google shows "closes 2 AM" but no verified weekly schedule.
 * - Area → branch lists are editorial ("closest first"), not delivery promises. Pages tell visitors to confirm service.
 */
export type LocalBranch = {
  slug: string; shortName: string; listedName: string; area: string;
  phone: string; phoneDisplay: string; address: string; plusCode: string;
  lat: number; lng: number; cid: string; serves: string[]; intro: string;
  /** Arabic page copy. `name` is the Google listing name, kept as listed (only the main branch's own name is given in Arabic). */
  ar: { name: string; area: string; address: string; serves: string[]; intro: string };
};
const mapsCid = (cid: string) => `https://www.google.com/maps?cid=${cid}`;
export const localBranches: readonly LocalBranch[] = [
  { slug: 'jazeera-al-hamra', shortName: 'Jazeera Al Hamra', listedName: 'Al Mina Pharmacy', area: 'Al Jazeera Al Hamra',
    phone: '+971504825007', phoneDisplay: '050 482 5007', address: 'Al Jazeera Al Hamra, Ras Al Khaimah, UAE', plusCode: 'PR69+G4',
    lat: 25.7112588, lng: 55.8178035, cid: '14115394649694506323',
    serves: ['Al Jazeera Al Hamra', 'Al Hamra Village', 'Mina Al Arab', 'Al Marjan Island'],
    intro: 'Our Al Jazeera Al Hamra branch is the closest Al Mina pharmacy to Al Hamra Village, Mina Al Arab and the Al Marjan Island resorts.',
    ar: { name: 'صيدلية الميناء', area: 'الجزيرة الحمراء', address: 'الجزيرة الحمراء، رأس الخيمة، الإمارات العربية المتحدة',
      serves: ['الجزيرة الحمراء', 'قرية الحمراء', 'ميناء العرب', 'جزيرة المرجان'],
      intro: 'فرعنا في الجزيرة الحمراء هو أقرب فروع صيدلية الميناء إلى قرية الحمراء وميناء العرب ومنتجعات جزيرة المرجان.' } },
  { slug: 'al-hamra-jazeera-smart', shortName: 'Al Jazeera Al Hamra (Smart Pharmacy)', listedName: 'Smart Pharmacy', area: 'Al Jazeera Al Hamra',
    phone: '+97172432632', phoneDisplay: '07 243 2632', address: 'Al Jazeera Al Hamra, Ras Al Khaimah, UAE', plusCode: 'PR46+JM',
    lat: 25.7065214, lng: 55.8117056, cid: '15895341283138996471',
    serves: ['Al Jazeera Al Hamra', 'Al Hamra Village', 'Mina Al Arab', 'Al Marjan Island'],
    intro: 'A second Al Mina branch in Al Jazeera Al Hamra, listed on Google as Smart Pharmacy, a short drive from the main Al Hamra branch.',
    ar: { name: 'Smart Pharmacy', area: 'الجزيرة الحمراء', address: 'الجزيرة الحمراء، رأس الخيمة، الإمارات العربية المتحدة',
      serves: ['الجزيرة الحمراء', 'قرية الحمراء', 'ميناء العرب', 'جزيرة المرجان'],
      intro: 'فرع ثانٍ لصيدلية الميناء في الجزيرة الحمراء، مُدرج على Google باسم Smart Pharmacy، ويبعد مسافة قصيرة بالسيارة عن فرع الحمراء الرئيسي.' } },
  { slug: 'sheikh-saqr-city', shortName: 'Sheikh Saqr City', listedName: 'Better Care Pharmacy', area: 'Sheikh Saqr City',
    phone: '+971504825105', phoneDisplay: '050 482 5105', address: '53 Sheikh Rashid Bin Saeed Al Maktoum Rd, Sheikh Saqr City, Ras Al Khaimah, UAE', plusCode: 'PWRP+V8',
    lat: 25.7421581, lng: 55.9357997, cid: '7402010475560131282',
    serves: ['Sheikh Saqr City', 'Al Riffah', 'Al Nakheel', 'Ras Al Khaimah city'],
    intro: 'Our Sheikh Saqr City branch, on Sheikh Rashid Bin Saeed Al Maktoum Road, serves the city side of Ras Al Khaimah.',
    ar: { name: 'Better Care Pharmacy', area: 'مدينة الشيخ صقر', address: '53 شارع الشيخ راشد بن سعيد آل مكتوم، مدينة الشيخ صقر، رأس الخيمة، الإمارات العربية المتحدة',
      serves: ['مدينة الشيخ صقر', 'الرفاعة', 'النخيل', 'مدينة رأس الخيمة'],
      intro: 'فرعنا في مدينة الشيخ صقر، على شارع الشيخ راشد بن سعيد آل مكتوم، يخدم جانب المدينة من رأس الخيمة.' } },
  { slug: 'al-hudeeba', shortName: 'Al Hudeeba', listedName: 'Prime Care Pharmacy', area: 'Al Hudeeba',
    phone: '+97172218835', phoneDisplay: '07 221 8835', address: 'Al Hudlabah St, Al Hudeeba, Ras Al Khaimah, UAE', plusCode: 'QXXP+8F',
    lat: 25.7983573, lng: 55.9861947, cid: '10053750640726859636',
    serves: ['Al Hudeeba', 'Al Dhait', 'Al Riffah', 'northern Ras Al Khaimah'],
    intro: 'Our Al Hudeeba branch, on Al Hudlabah Street, serves northern Ras Al Khaimah including Al Dhait.',
    ar: { name: 'Prime Care Pharmacy', area: 'الحديبة', address: 'شارع الحدلبة، الحديبة، رأس الخيمة، الإمارات العربية المتحدة',
      serves: ['الحديبة', 'الظيت', 'الرفاعة', 'شمال رأس الخيمة'],
      intro: 'فرعنا في الحديبة، على شارع الحدلبة، يخدم شمال رأس الخيمة بما في ذلك منطقة الظيت.' } },
];
export const branchMapsUrl = (branch: LocalBranch) => mapsCid(branch.cid);
export const branchBySlug = (slug: string) => localBranches.find(branch => branch.slug === slug) ?? null;
export const branchPath = (branch: LocalBranch) => `/ras-al-khaimah/${branch.slug}`;

export type LocalArea = {
  slug: string; name: string; title: string; description: string; lead: string; paragraphs: string[]; landmarks: string[];
  branches: string[]; faqs: { q: string; a: string }[];
  /** Arabic page copy, the same facts as the English. */
  ar: { name: string; title: string; description: string; lead: string; paragraphs: string[]; landmarks: string[]; faqs: { q: string; a: string }[] };
};
const confirm = 'Delivery depends on your address, the time and stock, so call or WhatsApp the branch to confirm before you order. Delivery charges and the final total are shown at checkout.';
const confirmAr = 'يعتمد التوصيل على عنوانك والوقت وتوفّر المنتجات، لذا اتصل بالفرع أو راسله عبر واتساب للتأكد قبل الطلب. تظهر رسوم التوصيل والمبلغ الإجمالي النهائي عند إتمام الطلب.';
export const localAreas: readonly LocalArea[] = [
  { slug: 'al-marjan-island', name: 'Al Marjan Island',
    title: 'Pharmacy Delivery in Al Marjan Island, Ras Al Khaimah',
    description: 'Order pharmacy, skincare, baby care and sun care from Al Mina Pharmacy for Al Marjan Island homes and resorts. Call or WhatsApp a branch to confirm delivery.',
    lead: 'Pharmacy, skincare and everyday essentials for Al Marjan Island residents and resort guests, from the Al Mina branches in Al Jazeera Al Hamra.',
    paragraphs: [
      'Al Marjan Island is Ras Al Khaimah’s island resort destination, with beach hotels, apartments and a growing waterfront community. Guests and residents often need small, urgent things: sun protection, after-sun care, baby essentials, first aid and over-the-counter care.',
      'Al Mina Pharmacy’s Al Jazeera Al Hamra branches are the closest to the island. Tell the pharmacy your building or resort and room details when you call or WhatsApp, and they will confirm whether and when they can deliver.',
      confirm],
    landmarks: ['Al Marjan Island resorts and beach hotels', 'Waterfront apartments and villas'],
    branches: ['jazeera-al-hamra', 'al-hamra-jazeera-smart'],
    faqs: [
      { q: 'Does Al Mina Pharmacy deliver to hotels and resorts on Al Marjan Island?', a: 'Contact the branch with the hotel name and your room or reception details. They confirm availability and timing for your address before you order.' },
      { q: 'Which pharmacy is closest to Al Marjan Island?', a: 'Our two Al Jazeera Al Hamra branches are the closest Al Mina pharmacies to the island. Use the Google Maps links on this page for directions.' },
      { q: 'Can I buy sun care and baby products online?', a: 'Yes. Browse the online catalogue, add items to your cart and check the delivery charge and total at checkout. Guest checkout is available.' }] ,
    ar: { name: 'جزيرة المرجان',
      title: 'توصيل الصيدلية إلى جزيرة المرجان، رأس الخيمة',
      description: 'اطلب منتجات الصيدلية والعناية بالبشرة والأطفال والوقاية من الشمس من صيدلية الميناء لمنازل ومنتجعات جزيرة المرجان. اتصل بالفرع أو راسله عبر واتساب للتأكد من التوصيل.',
      lead: 'منتجات الصيدلية والعناية بالبشرة والاحتياجات اليومية لسكان جزيرة المرجان وضيوف منتجعاتها، من فرعَي صيدلية الميناء في الجزيرة الحمراء.',
      paragraphs: [
        'جزيرة المرجان هي وجهة المنتجعات في رأس الخيمة، وفيها فنادق شاطئية وشقق ومجتمع متنامٍ على الواجهة البحرية. كثيرًا ما يحتاج الضيوف والسكان إلى أشياء صغيرة وعاجلة: واقي الشمس، والعناية بعد التعرض للشمس، ومستلزمات الأطفال، والإسعافات الأولية، والمنتجات التي تُصرف دون وصفة طبية.',
        'فرعا صيدلية الميناء في الجزيرة الحمراء هما الأقرب إلى الجزيرة. أخبر الصيدلية باسم المبنى أو المنتجع ورقم الغرفة عند الاتصال أو المراسلة عبر واتساب، وسيؤكدون لك إن كان التوصيل ممكنًا وموعده.',
        confirmAr],
      landmarks: ['منتجعات وفنادق جزيرة المرجان الشاطئية', 'شقق وفلل الواجهة البحرية'],
      faqs: [
        { q: 'هل توصل صيدلية الميناء إلى الفنادق والمنتجعات في جزيرة المرجان؟', a: 'تواصل مع الفرع وأخبره باسم الفندق ورقم غرفتك أو بيانات الاستقبال. سيؤكد لك الفرع التوفر والتوقيت لعنوانك قبل أن تطلب.' },
        { q: 'ما أقرب صيدلية إلى جزيرة المرجان؟', a: 'فرعا صيدلية الميناء في الجزيرة الحمراء هما الأقرب إلى الجزيرة. استخدم روابط خرائط Google في هذه الصفحة للاتجاهات.' },
        { q: 'هل يمكنني شراء منتجات الوقاية من الشمس ومنتجات الأطفال عبر الإنترنت؟', a: 'نعم. تصفّح الكتالوج على الإنترنت وأضف المنتجات إلى سلة التسوق، وراجع رسوم التوصيل والمبلغ الإجمالي عند إتمام الطلب. يمكنك الطلب كضيف دون إنشاء حساب.' }] } },  { slug: 'mina-al-arab', name: 'Mina Al Arab',
    title: 'Pharmacy Delivery in Mina Al Arab, Ras Al Khaimah',
    description: 'Al Mina Pharmacy serves Mina Al Arab with pharmacy, skincare, baby and wellness products. Order online and confirm delivery with the Al Hamra branches.',
    lead: 'Online pharmacy ordering for Mina Al Arab homes, with the Al Mina branches in neighbouring Al Jazeera Al Hamra.',
    paragraphs: [
      'Mina Al Arab is a waterfront residential community on the coast of Ras Al Khaimah, close to Al Hamra. Families and holiday-home guests here use the Al Mina branches in Al Jazeera Al Hamra for everyday health, skincare and baby care.',
      'Order online for the full range, or call the branch if you want help choosing a product. Check packaging and directions before use, and speak to a pharmacist for medical advice.',
      confirm],
    landmarks: ['Mina Al Arab waterfront and lagoons', 'Hayat Island', 'Al Hamra Village nearby'],
    branches: ['jazeera-al-hamra', 'al-hamra-jazeera-smart'],
    faqs: [
      { q: 'Can I order pharmacy products for delivery to Mina Al Arab?', a: 'Add products to your cart and enter your address at checkout. Call the branch if you need help confirming service to your building.' },
      { q: 'Which Al Mina branch is nearest to Mina Al Arab?', a: 'The Al Jazeera Al Hamra branches are the nearest. See the branch cards on this page for phone numbers and Google Maps directions.' }] ,
    ar: { name: 'ميناء العرب',
      title: 'توصيل الصيدلية إلى ميناء العرب، رأس الخيمة',
      description: 'تخدم صيدلية الميناء منطقة ميناء العرب بمنتجات الصيدلية والعناية بالبشرة والأطفال والصحة العامة. اطلب عبر الإنترنت وتأكد من التوصيل مع فرعَي الحمراء.',
      lead: 'طلب منتجات الصيدلية عبر الإنترنت لمنازل ميناء العرب، مع فرعَي صيدلية الميناء في الجزيرة الحمراء المجاورة.',
      paragraphs: [
        'ميناء العرب مجتمع سكني على الواجهة البحرية في ساحل رأس الخيمة، قريب من الحمراء. تعتمد العائلات وضيوف بيوت العطلات هنا على فرعَي صيدلية الميناء في الجزيرة الحمراء لاحتياجاتهم اليومية من منتجات الصحة والعناية بالبشرة والأطفال.',
        'اطلب عبر الإنترنت لتصل إلى التشكيلة الكاملة، أو اتصل بالفرع إذا احتجت مساعدة في اختيار منتج. اقرأ العبوة وطريقة الاستعمال قبل الاستخدام، واستشر الصيدلي للحصول على نصيحة طبية.',
        confirmAr],
      landmarks: ['الواجهة البحرية والبحيرات في ميناء العرب', 'جزيرة حياة', 'قرية الحمراء القريبة'],
      faqs: [
        { q: 'هل يمكنني طلب منتجات الصيدلية مع التوصيل إلى ميناء العرب؟', a: 'أضف المنتجات إلى سلة التسوق وأدخل عنوانك عند إتمام الطلب. اتصل بالفرع إذا احتجت مساعدة في التأكد من التوصيل إلى مبناك.' },
        { q: 'ما أقرب فرع لصيدلية الميناء إلى ميناء العرب؟', a: 'فرعا الجزيرة الحمراء هما الأقرب. راجع بطاقات الفروع في هذه الصفحة لأرقام الهواتف والاتجاهات على خرائط Google.' }] } },  { slug: 'al-hamra', name: 'Al Hamra',
    title: 'Pharmacy in Al Hamra, Ras Al Khaimah | Delivery & Branches',
    description: 'Two Al Mina Pharmacy branches in Al Jazeera Al Hamra, Ras Al Khaimah. Pharmacy, skincare and baby care with phone numbers, directions and online ordering.',
    lead: 'Two Al Mina branches serve Al Jazeera Al Hamra and Al Hamra Village, with online ordering for everyday pharmacy and personal care.',
    paragraphs: [
      'Al Hamra covers Al Jazeera Al Hamra and the Al Hamra Village community, including beachside hotels and residences. Al Mina Pharmacy runs two branches here, so there is usually one close by.',
      'Visit the branch, call ahead for stock, or order online from the catalogue. For guests staying at the Ritz-Carlton Ras Al Khaimah, Al Hamra Beach and other Al Hamra resorts, contact the branch with your hotel name to ask about delivery. Al Mina Pharmacy is independent and is not affiliated with any hotel.',
      confirm],
    landmarks: ['Al Hamra Village', 'Al Hamra Mall and marina area', 'Al Hamra beachfront resorts'],
    branches: ['jazeera-al-hamra', 'al-hamra-jazeera-smart'],
    faqs: [
      { q: 'Is there an Al Mina Pharmacy in Al Hamra?', a: 'Yes, two. Both are in Al Jazeera Al Hamra and are listed on Google Maps. Their phone numbers and map links are on this page.' },
      { q: 'Can resort guests in Al Hamra order from Al Mina Pharmacy?', a: 'Contact a branch with your hotel and room details, and they will confirm whether they can deliver to you.' }] ,
    ar: { name: 'الحمراء',
      title: 'صيدلية في الحمراء، رأس الخيمة | التوصيل والفروع',
      description: 'فرعان لصيدلية الميناء في الجزيرة الحمراء، رأس الخيمة. منتجات الصيدلية والعناية بالبشرة والأطفال مع أرقام الهواتف والاتجاهات والطلب عبر الإنترنت.',
      lead: 'يخدم فرعان لصيدلية الميناء الجزيرة الحمراء وقرية الحمراء، مع إمكانية الطلب عبر الإنترنت لاحتياجات الصيدلية والعناية الشخصية اليومية.',
      paragraphs: [
        'تشمل الحمراء الجزيرة الحمراء ومجتمع قرية الحمراء، بما فيها من فنادق ومساكن شاطئية. لصيدلية الميناء فرعان هنا، لذلك يوجد عادةً فرع قريب منك.',
        'زُر الفرع، أو اتصل مسبقًا للسؤال عن توفر المنتج، أو اطلب عبر الإنترنت من الكتالوج. إذا كنت تقيم في ريتز كارلتون رأس الخيمة أو الحمراء بيتش أو غيرهما من منتجعات الحمراء، فتواصل مع الفرع وأخبره باسم الفندق لتسأل عن التوصيل. صيدلية الميناء صيدلية مستقلة ولا تتبع أي فندق.',
        confirmAr],
      landmarks: ['قرية الحمراء', 'الحمراء مول ومنطقة المرسى', 'منتجعات الحمراء على الشاطئ'],
      faqs: [
        { q: 'هل توجد صيدلية الميناء في الحمراء؟', a: 'نعم، فرعان، كلاهما في الجزيرة الحمراء ومُدرجان على خرائط Google. أرقام هواتفهما وروابط الخرائط في هذه الصفحة.' },
        { q: 'هل يمكن لضيوف المنتجعات في الحمراء الطلب من صيدلية الميناء؟', a: 'تواصل مع أحد الفروع وأخبره باسم الفندق ورقم غرفتك، وسيؤكد لك إن كان التوصيل إليك ممكنًا.' }] } },  { slug: 'al-riffah', name: 'Al Riffah',
    title: 'Pharmacy Delivery in Al Riffah, Ras Al Khaimah',
    description: 'Order pharmacy, skincare and baby products from Al Mina Pharmacy for Al Riffah, Ras Al Khaimah. Branches in Sheikh Saqr City and Al Hudeeba help confirm delivery.',
    lead: 'Everyday pharmacy and personal care for Al Riffah residents, with Al Mina branches in Sheikh Saqr City and Al Hudeeba.',
    paragraphs: [
      'Al Riffah is a residential district of Ras Al Khaimah city. Our Sheikh Saqr City and Al Hudeeba branches are the Al Mina pharmacies closest to it, and either can confirm delivery to your address.',
      'Order skincare, baby care, vitamins and household health essentials online, or call a branch for help. Medicines may need a pharmacist’s advice or a prescription, so ask the branch if you are unsure.',
      confirm],
    landmarks: ['Al Riffah residential area', 'Sheikh Saqr City', 'Al Hudeeba'],
    branches: ['sheikh-saqr-city', 'al-hudeeba'],
    faqs: [
      { q: 'Which Al Mina branch serves Al Riffah?', a: 'Our Sheikh Saqr City and Al Hudeeba branches are the closest. Call either to confirm delivery to your address.' },
      { q: 'Can I order without creating an account?', a: 'Yes. Guest checkout is available, and the delivery charge and final total are shown before you place your order.' }] ,
    ar: { name: 'الرفاعة',
      title: 'توصيل الصيدلية إلى الرفاعة، رأس الخيمة',
      description: 'اطلب منتجات الصيدلية والعناية بالبشرة والأطفال من صيدلية الميناء إلى الرفاعة في رأس الخيمة. يساعدك فرعا مدينة الشيخ صقر والحديبة في التأكد من التوصيل.',
      lead: 'منتجات الصيدلية والعناية الشخصية اليومية لسكان الرفاعة، مع فرعَي صيدلية الميناء في مدينة الشيخ صقر والحديبة.',
      paragraphs: [
        'الرفاعة منطقة سكنية في مدينة رأس الخيمة. فرعانا في مدينة الشيخ صقر والحديبة هما أقرب فروع صيدلية الميناء إليها، ويمكن لأيٍّ منهما تأكيد التوصيل إلى عنوانك.',
        'اطلب منتجات العناية بالبشرة والأطفال والفيتامينات ومستلزمات الصحة المنزلية عبر الإنترنت، أو اتصل بأحد الفروع للمساعدة. قد تحتاج بعض الأدوية إلى استشارة الصيدلي أو وصفة طبية، فاسأل الفرع إذا لم تكن متأكدًا.',
        confirmAr],
      landmarks: ['منطقة الرفاعة السكنية', 'مدينة الشيخ صقر', 'الحديبة'],
      faqs: [
        { q: 'أي فرع لصيدلية الميناء يخدم الرفاعة؟', a: 'فرعا مدينة الشيخ صقر والحديبة هما الأقرب. اتصل بأيٍّ منهما للتأكد من التوصيل إلى عنوانك.' },
        { q: 'هل يمكنني الطلب دون إنشاء حساب؟', a: 'نعم. يمكنك الطلب كضيف، وتظهر رسوم التوصيل والمبلغ الإجمالي النهائي قبل تأكيد الطلب.' }] } },];
export const areaBySlug = (slug: string) => localAreas.find(area => area.slug === slug) ?? null;
export const areaPath = (area: LocalArea) => `/ras-al-khaimah/${area.slug}`;
/** The Arabic twin of a local page's English address. Slugs stay the same, so the pair is always known. */
export const arabicLocalPath = (path: string) => '/ar' + path;

/** Other Ras Al Khaimah areas named in plain text on the hub, without a page each (thin pages would be doorway pages). */
export const otherAreas = ['Al Dhait', 'Al Nakheel', 'Al Qawasim Corniche', 'Al Mamourah', 'Julfar', 'Khuzam', 'Al Qusaidat', 'Al Ghail', 'Digdagga', 'Al Jazeera Al Hamra', 'Sheikh Saqr City', 'Al Hudeeba'] as const;
/** The same areas in Arabic, in the same order. */
export const otherAreasAr = ['الظيت', 'النخيل', 'كورنيش القواسم', 'المعمورة', 'جلفار', 'خزام', 'القصيدات', 'الغيل', 'دقداقة', 'الجزيرة الحمراء', 'مدينة الشيخ صقر', 'الحديبة'] as const;
export const hotelsPath = '/ras-al-khaimah/hotels-and-resorts';
export const localHubSlugs = ['hotels-and-resorts'] as const;
export const localSlugs = [...localBranches.map(branch => branch.slug), ...localAreas.map(area => area.slug), ...localHubSlugs];
export const localPaths = ['/ras-al-khaimah', ...localSlugs.map(slug => `/ras-al-khaimah/${slug}`)];
export const arabicLocalPaths = localPaths.map(arabicLocalPath);
