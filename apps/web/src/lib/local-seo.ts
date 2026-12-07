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
};
const mapsCid = (cid: string) => `https://www.google.com/maps?cid=${cid}`;
export const localBranches: readonly LocalBranch[] = [
  { slug: 'jazeera-al-hamra', shortName: 'Jazeera Al Hamra', listedName: 'Al Mina Pharmacy', area: 'Al Jazeera Al Hamra',
    phone: '+971504825007', phoneDisplay: '050 482 5007', address: 'Al Jazeera Al Hamra, Ras Al Khaimah, UAE', plusCode: 'PR69+G4',
    lat: 25.7112588, lng: 55.8178035, cid: '14115394649694506323',
    serves: ['Al Jazeera Al Hamra', 'Al Hamra Village', 'Mina Al Arab', 'Al Marjan Island'],
    intro: 'Our Al Jazeera Al Hamra branch is the closest Al Mina pharmacy to Al Hamra Village, Mina Al Arab and the Al Marjan Island resorts.' },
  { slug: 'al-hamra-jazeera-smart', shortName: 'Al Jazeera Al Hamra (Smart Pharmacy)', listedName: 'Smart Pharmacy', area: 'Al Jazeera Al Hamra',
    phone: '+97172432632', phoneDisplay: '07 243 2632', address: 'Al Jazeera Al Hamra, Ras Al Khaimah, UAE', plusCode: 'PR46+JM',
    lat: 25.7065214, lng: 55.8117056, cid: '15895341283138996471',
    serves: ['Al Jazeera Al Hamra', 'Al Hamra Village', 'Mina Al Arab', 'Al Marjan Island'],
    intro: 'A second Al Mina branch in Al Jazeera Al Hamra, listed on Google as Smart Pharmacy, a short drive from the main Al Hamra branch.' },
  { slug: 'sheikh-saqr-city', shortName: 'Sheikh Saqr City', listedName: 'Better Care Pharmacy', area: 'Sheikh Saqr City',
    phone: '+971504825105', phoneDisplay: '050 482 5105', address: '53 Sheikh Rashid Bin Saeed Al Maktoum Rd, Sheikh Saqr City, Ras Al Khaimah, UAE', plusCode: 'PWRP+V8',
    lat: 25.7421581, lng: 55.9357997, cid: '7402010475560131282',
    serves: ['Sheikh Saqr City', 'Al Riffah', 'Al Nakheel', 'Ras Al Khaimah city'],
    intro: 'Our Sheikh Saqr City branch, on Sheikh Rashid Bin Saeed Al Maktoum Road, serves the city side of Ras Al Khaimah.' },
  { slug: 'al-hudeeba', shortName: 'Al Hudeeba', listedName: 'Prime Care Pharmacy', area: 'Al Hudeeba',
    phone: '+97172218835', phoneDisplay: '07 221 8835', address: 'Al Hudlabah St, Al Hudeeba, Ras Al Khaimah, UAE', plusCode: 'QXXP+8F',
    lat: 25.7983573, lng: 55.9861947, cid: '10053750640726859636',
    serves: ['Al Hudeeba', 'Al Dhait', 'Al Riffah', 'northern Ras Al Khaimah'],
    intro: 'Our Al Hudeeba branch, on Al Hudlabah Street, serves northern Ras Al Khaimah including Al Dhait.' },
];
export const branchMapsUrl = (branch: LocalBranch) => mapsCid(branch.cid);
export const branchBySlug = (slug: string) => localBranches.find(branch => branch.slug === slug) ?? null;
export const branchPath = (branch: LocalBranch) => `/ras-al-khaimah/${branch.slug}`;

export type LocalArea = {
  slug: string; name: string; title: string; description: string; lead: string; paragraphs: string[]; landmarks: string[];
  branches: string[]; faqs: { q: string; a: string }[];
};
const confirm = 'Delivery depends on your address, the time and stock, so call or WhatsApp the branch to confirm before you order. Delivery charges and the final total are shown at checkout.';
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
      { q: 'Can I buy sun care and baby products online?', a: 'Yes. Browse the online catalogue, add items to your cart and check the delivery charge and total at checkout. Guest checkout is available.' }] },
  { slug: 'mina-al-arab', name: 'Mina Al Arab',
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
      { q: 'Which Al Mina branch is nearest to Mina Al Arab?', a: 'The Al Jazeera Al Hamra branches are the nearest. See the branch cards on this page for phone numbers and Google Maps directions.' }] },
  { slug: 'al-hamra', name: 'Al Hamra',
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
      { q: 'Can resort guests in Al Hamra order from Al Mina Pharmacy?', a: 'Contact a branch with your hotel and room details, and they will confirm whether they can deliver to you.' }] },
  { slug: 'al-riffah', name: 'Al Riffah',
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
      { q: 'Can I order without creating an account?', a: 'Yes. Guest checkout is available, and the delivery charge and final total are shown before you place your order.' }] },
];
export const areaBySlug = (slug: string) => localAreas.find(area => area.slug === slug) ?? null;
export const areaPath = (area: LocalArea) => `/ras-al-khaimah/${area.slug}`;

/** Other Ras Al Khaimah areas named in plain text on the hub, without a page each (thin pages would be doorway pages). */
export const otherAreas = ['Al Dhait', 'Al Nakheel', 'Al Qawasim Corniche', 'Al Mamourah', 'Julfar', 'Khuzam', 'Al Qusaidat', 'Al Ghail', 'Digdagga', 'Al Jazeera Al Hamra', 'Sheikh Saqr City', 'Al Hudeeba'] as const;
export const hotelsPath = '/ras-al-khaimah/hotels-and-resorts';
export const localHubSlugs = ['hotels-and-resorts'] as const;
export const localSlugs = [...localBranches.map(branch => branch.slug), ...localAreas.map(area => area.slug), ...localHubSlugs];
export const localPaths = ['/ras-al-khaimah', ...localSlugs.map(slug => `/ras-al-khaimah/${slug}`)];
