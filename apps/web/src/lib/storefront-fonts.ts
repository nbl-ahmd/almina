import localFont from 'next/font/local';

const manrope = localFont({
  src: '../app/fonts/market-green/Manrope.woff2',
  variable: '--font-manrope',
  weight: '400 800',
  display: 'swap',
});
const arabic = localFont({
  src: '../app/fonts/market-green/NotoSansArabic.woff2',
  variable: '--font-arabic',
  weight: '400 800',
  display: 'swap',
  preload: false,
});
export const storefrontFontVariables = `${manrope.variable} ${arabic.variable}`;
