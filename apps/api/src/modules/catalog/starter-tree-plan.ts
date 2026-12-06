/** The suggested starting hierarchy, offered once in the admin console and by `npm run db:categories:plan`.
 *  It names existing categories; only those marked `create` are ever added. */
export const starterTreeVersion = 'category-tree-v1';
export const starterTree: unknown = {
  "version": starterTreeVersion,
  "mainCategories": [
    { "name": "Beauty Care", "nameAr": "العناية بالجمال", "sections": [
      { "name": "Skincare", "nameAr": "العناية بالبشرة", "subcategories": [
        { "name": "Face Wash & Cleansers", "nameAr": "غسول ومنظفات الوجه" },
        { "name": "Face Moisturisers", "nameAr": "مرطبات الوجه" },
        { "name": "Serums & Treatments", "nameAr": "السيروم والعلاجات" },
        { "name": "Face Masks & Scrubs", "nameAr": "أقنعة ومقشرات الوجه" },
        { "name": "Eye Care Creams", "nameAr": "كريمات العين" },
        { "name": "Toners & Makeup Removers", "nameAr": "التونر ومزيلات المكياج" }
      ] },
      { "name": "Hair Care", "nameAr": "العناية بالشعر", "subcategories": [
        { "name": "Shampoo", "nameAr": "الشامبو" },
        { "name": "Conditioner", "nameAr": "البلسم" },
        { "name": "Hair Oils & Serums", "nameAr": "زيوت وسيروم الشعر" },
        { "name": "Hair Masks", "nameAr": "أقنعة الشعر" },
        { "name": "Hair Styling", "nameAr": "تصفيف الشعر" },
        { "name": "Hair Colour", "nameAr": "صبغات الشعر" }
      ] },
      { "name": "Sun Care", "nameAr": "العناية من الشمس", "subcategories": [
        { "name": "Sunscreen", "nameAr": "واقي الشمس" },
        { "name": "After Sun", "nameAr": "العناية بعد الشمس" }
      ] },
      { "name": "Lip Care", "nameAr": "العناية بالشفاه", "subcategories": [
        { "name": "Lip Balms", "nameAr": "مرطب الشفاه" },
        { "name": "Lip Treatments", "nameAr": "علاجات الشفاه" }
      ] },
      { "name": "Cosmetics", "nameAr": "مستحضرات التجميل", "subcategories": [
        { "name": "Face Makeup", "nameAr": "مكياج الوجه" },
        { "name": "Eye Makeup", "nameAr": "مكياج العيون" },
        { "name": "Lip Makeup", "nameAr": "مكياج الشفاه" }
      ] },
      { "name": "Nail Care", "nameAr": "العناية بالأظافر", "subcategories": [
        { "name": "Nail Polish", "nameAr": "طلاء الأظافر" },
        { "name": "Nail Tools", "nameAr": "أدوات الأظافر" }
      ] },
      { "name": "Fragrances", "nameAr": "العطور", "subcategories": [
        { "name": "Women's Fragrances", "nameAr": "عطور نسائية" },
        { "name": "Men's Fragrances", "nameAr": "عطور رجالية" }
      ] }
    ] },
    { "name": "Sports Nutrition", "nameAr": "التغذية الرياضية", "sections": [
      { "name": "Proteins", "nameAr": "البروتينات", "create": true, "subcategories": [
        { "name": "Whey Protein", "nameAr": "بروتين مصل اللبن" },
        { "name": "Isolate Proteins", "nameAr": "البروتين المعزول" },
        { "name": "Mass Gainers", "nameAr": "مكملات زيادة الوزن" },
        { "name": "Plant Proteins", "nameAr": "البروتين النباتي" },
        { "name": "Casein", "nameAr": "بروتين الكازين" }
      ] },
      { "name": "Amino Acids", "nameAr": "الأحماض الأمينية", "create": true, "subcategories": [
        { "name": "Essential Amino Acids", "nameAr": "الأحماض الأمينية الأساسية" },
        { "name": "BCAA", "nameAr": "الأحماض الأمينية متشعبة السلسلة" },
        { "name": "Glutamine", "nameAr": "الجلوتامين" }
      ] },
      { "name": "Protein Bars & Drinks", "nameAr": "ألواح ومشروبات البروتين", "create": true, "subcategories": [
        { "name": "Protein Bars", "nameAr": "ألواح البروتين" },
        { "name": "Protein Drinks", "nameAr": "مشروبات البروتين" },
        { "name": "Snack Bars", "nameAr": "ألواح الوجبات الخفيفة" }
      ] },
      { "name": "Pre-Workout & Energy", "nameAr": "ما قبل التمرين والطاقة", "create": true, "subcategories": [
        { "name": "Pre-Workout Supplements", "nameAr": "مكملات ما قبل التمرين" },
        { "name": "Energy Drinks & Shots", "nameAr": "مشروبات الطاقة" },
        { "name": "Creatine", "nameAr": "الكرياتين" },
        { "name": "Electrolytes", "nameAr": "الإلكتروليتات" }
      ] },
      { "name": "Weight Management", "nameAr": "التحكم في الوزن", "create": true, "subcategories": [
        { "name": "Keto Diet", "nameAr": "حمية الكيتو" },
        { "name": "Fat Burners", "nameAr": "حارقات الدهون" },
        { "name": "L-Carnitine", "nameAr": "إل-كارنيتين" }
      ] },
      { "name": "Sports Accessories", "nameAr": "مستلزمات الرياضة", "create": true, "subcategories": [
        { "name": "Shaker Bottles", "nameAr": "عبوات الخلط" },
        { "name": "Fitness Accessories", "nameAr": "ملحقات اللياقة" }
      ] }
    ] },
    { "name": "Nutrition & Supplements", "nameAr": "التغذية والمكملات", "sections": [
      { "name": "Vitamins & Supplements", "nameAr": "الفيتامينات والمكملات", "subcategories": [
        { "name": "Multivitamins", "nameAr": "الفيتامينات المتعددة" },
        { "name": "Vitamins", "nameAr": "الفيتامينات" },
        { "name": "Minerals", "nameAr": "المعادن" },
        { "name": "Fish Oil & Omega", "nameAr": "زيت السمك وأوميغا" },
        { "name": "Probiotics", "nameAr": "البروبيوتيك" },
        { "name": "Collagen & Beauty", "nameAr": "الكولاجين والجمال" },
        { "name": "Joint Support", "nameAr": "دعم المفاصل" }
      ] },
      { "name": "Nutrition", "nameAr": "التغذية", "subcategories": [
        { "name": "Meal Replacements", "nameAr": "بدائل الوجبات" },
        { "name": "Sweeteners & Healthy Foods", "nameAr": "المحليات والأطعمة الصحية" }
      ] }
    ] },
    { "name": "Home Healthcare", "nameAr": "الرعاية الصحية المنزلية", "sections": [
      { "name": "Medical Equipment", "nameAr": "الأجهزة الطبية", "subcategories": [
        { "name": "Blood Pressure Monitors", "nameAr": "أجهزة قياس ضغط الدم" },
        { "name": "Glucose Meters", "nameAr": "أجهزة قياس السكر" },
        { "name": "Thermometers", "nameAr": "موازين الحرارة" },
        { "name": "Nebulisers & Inhalers", "nameAr": "أجهزة البخار والاستنشاق" }
      ] },
      { "name": "Medical Supplies", "nameAr": "المستلزمات الطبية", "subcategories": [
        { "name": "Face Masks & Gloves", "nameAr": "الكمامات والقفازات" },
        { "name": "Needles & Syringes", "nameAr": "الإبر والمحاقن" },
        { "name": "Sanitisers & Disinfectants", "nameAr": "المعقمات والمطهرات" }
      ] },
      { "name": "First Aid", "nameAr": "الإسعافات الأولية", "subcategories": [
        { "name": "Bandages & Gauze", "nameAr": "الضمادات والشاش" },
        { "name": "Plasters", "nameAr": "اللصقات الطبية" },
        { "name": "Antiseptics", "nameAr": "المطهرات" }
      ] },
      { "name": "Supports & Braces", "nameAr": "الدعامات والأربطة", "subcategories": [
        { "name": "Neck Support", "nameAr": "دعامات الرقبة" },
        { "name": "Back Support", "nameAr": "دعامات الظهر" },
        { "name": "Knee & Ankle Support", "nameAr": "دعامات الركبة والكاحل" },
        { "name": "Wrist & Elbow Support", "nameAr": "دعامات الرسغ والمرفق" }
      ] },
      { "name": "Diaper", "nameAr": "حفاضات الكبار", "subcategories": [
        { "name": "Adult Pull-Up Pants", "nameAr": "حفاضات كبار على شكل سروال" },
        { "name": "Underpads", "nameAr": "المفارش الواقية" }
      ] }
    ] },
    { "name": "Mother & Baby Care", "nameAr": "العناية بالأم والطفل", "sections": [
      { "name": "Baby Care", "nameAr": "العناية بالطفل", "subcategories": [
        { "name": "Baby Wash & Shampoo", "nameAr": "غسول وشامبو الأطفال" },
        { "name": "Baby Creams & Lotions", "nameAr": "كريمات ولوشن الأطفال" },
        { "name": "Baby Oils & Powders", "nameAr": "زيوت وبودرة الأطفال" },
        { "name": "Baby Wipes", "nameAr": "مناديل الأطفال المبللة" },
        { "name": "Baby Diapers", "nameAr": "حفاضات الأطفال" }
      ] },
      { "name": "Baby Feeding", "nameAr": "تغذية الرضع", "subcategories": [
        { "name": "Feeding Bottles & Teats", "nameAr": "زجاجات الرضاعة والحلمات" },
        { "name": "Soothers", "nameAr": "اللهايات" },
        { "name": "Cups & Feeding Accessories", "nameAr": "الأكواب ومستلزمات التغذية" }
      ] },
      { "name": "Baby Milk & Nutrition", "nameAr": "حليب وغذاء الأطفال", "subcategories": [
        { "name": "Stage 1 (0–6 Months)", "nameAr": "المرحلة ١ (من الولادة إلى ٦ أشهر)" },
        { "name": "Stage 2 (6–12 Months)", "nameAr": "المرحلة ٢ (٦ إلى ١٢ شهراً)" },
        { "name": "Stage 3 (1–3 Years)", "nameAr": "المرحلة ٣ (من سنة إلى ٣ سنوات)" },
        { "name": "Stage 4 (3 Years & Up)", "nameAr": "المرحلة ٤ (٣ سنوات فأكثر)" },
        { "name": "Baby Cereals & Foods", "nameAr": "أغذية وحبوب الأطفال" }
      ] }
    ] },
    { "name": "Personal Care", "nameAr": "العناية الشخصية", "sections": [
      { "name": "Oral Care", "nameAr": "العناية بالفم", "subcategories": [
        { "name": "Toothpaste", "nameAr": "معجون الأسنان" },
        { "name": "Toothbrushes", "nameAr": "فرش الأسنان" },
        { "name": "Mouthwash", "nameAr": "غسول الفم" },
        { "name": "Floss & Interdental Care", "nameAr": "خيط الأسنان والعناية بين الأسنان" }
      ] },
      { "name": "Body Care", "nameAr": "العناية بالجسم", "subcategories": [
        { "name": "Body Wash & Soaps", "nameAr": "غسول الجسم والصابون" },
        { "name": "Body Lotions & Creams", "nameAr": "لوشن وكريمات الجسم" },
        { "name": "Body Oils & Scrubs", "nameAr": "زيوت ومقشرات الجسم" },
        { "name": "Hand Care", "nameAr": "العناية باليدين" }
      ] },
      { "name": "Deodorants", "nameAr": "مزيلات العرق", "subcategories": [
        { "name": "Roll-On Deodorants", "nameAr": "مزيل عرق رول أون" },
        { "name": "Spray Deodorants", "nameAr": "مزيل عرق بخاخ" },
        { "name": "Stick Deodorants", "nameAr": "مزيل عرق ستيك" }
      ] },
      { "name": "Foot Care", "nameAr": "العناية بالقدمين", "subcategories": [
        { "name": "Foot Creams", "nameAr": "كريمات القدمين" },
        { "name": "Foot Tools", "nameAr": "أدوات العناية بالقدمين" }
      ] },
      { "name": "Feminine Care", "nameAr": "العناية النسائية", "subcategories": [
        { "name": "Sanitary Pads & Tampons", "nameAr": "الفوط الصحية والسدادات" },
        { "name": "Intimate Wash", "nameAr": "غسول المنطقة الحساسة" }
      ] },
      { "name": "Sexual Wellness", "nameAr": "الصحة الجنسية" },
      { "name": "Condoms", "nameAr": "الواقي الذكري" }
    ] },
    { "name": "Medicines", "nameAr": "الأدوية", "sections": [
      { "name": "Cold & Flu", "nameAr": "البرد والإنفلونزا", "subcategories": [
        { "name": "Cold & Flu Tablets", "nameAr": "أقراص البرد والإنفلونزا" },
        { "name": "Cold & Flu Sachets & Syrups", "nameAr": "أكياس وشراب البرد والإنفلونزا" }
      ] },
      { "name": "Fever", "nameAr": "الحمى" },
      { "name": "Pain Relief", "nameAr": "تسكين الألم" },
      { "name": "Lozenges & Oral Refreshers", "nameAr": "أقراص المص ومنعشات الفم" }
    ] }
  ],
  "otherSections": [
    { "name": "General", "nameAr": "عام" }
  ]
};
