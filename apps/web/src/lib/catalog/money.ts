// Dependency-free so client components can format amounts without loading the catalogue schemas.
// Presentation only: amounts come from existing catalogue or checkout responses.
// Creating a number formatter is slow and a page formats hundreds of prices, so each one is made once.
const twoDecimals = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;
const arabicMoney = new Intl.NumberFormat('ar-AE', { style: 'currency', currency: 'AED', ...twoDecimals });
const amounts = { en: new Intl.NumberFormat('en-AE', twoDecimals), ar: new Intl.NumberFormat('ar-AE', twoDecimals) };
export const money = (value: number, locale: 'en' | 'ar' = 'en') => locale === 'en' ? `AED ${value.toFixed(2)}` : arabicMoney.format(value);
/** The figure alone, shown beside the dirham mark. */
export const amount = (value: number, locale: 'en' | 'ar' = 'en') => amounts[locale].format(value);
