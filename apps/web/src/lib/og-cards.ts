import { localAreas, localBranches } from './local-seo';

/** Fixed set of link-preview cards. The route only draws these keys, so it cannot be used to render arbitrary text. */
export type OgCard = { title: string; subtitle: string; tag: string };
const base: Record<string, OgCard> = {
  default: { tag: 'Ras Al Khaimah, UAE', title: 'Al Mina Pharmacy', subtitle: 'Online pharmacy: skincare, baby care, vitamins & health essentials' },
  'ras-al-khaimah': { tag: 'Local pharmacy', title: 'Pharmacy in Ras Al Khaimah', subtitle: 'Branches in Al Hamra, Sheikh Saqr City and Al Hudeeba' },
  'hotels-and-resorts': { tag: 'Hotels & resorts', title: 'Pharmacy for Resort Guests', subtitle: 'Al Marjan Island, Al Hamra and Mina Al Arab' },
  products: { tag: 'Shop', title: 'All Pharmacy Products', subtitle: 'Healthcare, skincare, baby care and wellness' },
  categories: { tag: 'Shop', title: 'Shop by Category', subtitle: 'Healthcare, skincare, baby care and wellness' },
  offers: { tag: 'Offers', title: 'Current Offers', subtitle: 'Pharmacy and personal care deals' },
  brands: { tag: 'Brands', title: 'Pharmacy Brands', subtitle: 'Skincare, baby and personal care brands' },
  about: { tag: 'About', title: 'About Al Mina Pharmacy', subtitle: 'Your neighbourhood pharmacy in Ras Al Khaimah' },
  contact: { tag: 'Contact', title: 'Contact Al Mina Pharmacy', subtitle: 'Call or WhatsApp your nearest branch' },
};
export const ogCards: Record<string, OgCard> = {
  ...base,
  ...Object.fromEntries(localBranches.map(branch => [branch.slug, { tag: 'Al Mina Pharmacy branch', title: `Pharmacy in ${branch.area}`, subtitle: `${branch.phoneDisplay} · Ras Al Khaimah` }])),
  ...Object.fromEntries(localAreas.map(area => [area.slug, { tag: 'Delivery area', title: `Pharmacy in ${area.name}`, subtitle: 'Al Mina Pharmacy, Ras Al Khaimah' }])),
};
