import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageMetadata, hasDuplicateQuery, isPublicPath, productData, breadcrumbData, serializeJsonLd, aggregateRatingData, reviewListData, websiteData, organizationData, branchData } from '../apps/web/src/lib/seo';
import { formatAedMinor, lowestDeliveryFeeMinor, countryDeliveryFeeMinor, merchantReturnPolicyData, shippingDetailsData, type ShippingPolicy } from '../apps/web/src/lib/policies';
import { readWebEnvironment } from '@almina/config/env';
import { sitemapQuerySchema } from '@almina/contracts';

const googleBot = { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } as const;

test('production public SEO and preview/filter exclusion agree', () => {
  const metadata = pageMetadata('https://shop.example.invalid', true, 'Skin care', 'Description', '/categories/skin');
  assert.deepEqual(metadata.alternates, { canonical: 'https://shop.example.invalid/categories/skin' });
  assert.deepEqual(metadata.robots, { index: true, follow: true, googleBot });
  assert.deepEqual(pageMetadata('https://shop.example.invalid', false, 'Title', 'Description', '/').robots,
    { index: false, follow: true, googleBot: { ...googleBot, index: false } });
  for (const key of ['q', 'page', 'category', 'sort', 'anything']) assert.ok(hasDuplicateQuery({ [key]: 'value' }));
  assert.equal(hasDuplicateQuery({ utm_source: ['one', 'two'], fbclid: 'x' }), false);
  for (const path of ['/cart', '/checkout', '/admin', '/admin/orders', '/login', '/authentication', '/search', '/foundation/status']) assert.equal(isPublicPath(path), false);
  for (const path of ['/', '/products', '/products/name--PD1', '/categories', '/categories/name--abc', '/offers', '/about', '/contact',
    '/privacy', '/returns', '/shipping', '/terms', '/brands/cerave', '/health-guides/sunscreen', '/ar/shop/skin-care']) assert.ok(isPublicPath(path));
});

test('imported SEO titles use the site suffix once', () => {
  const metadata = pageMetadata('https://shop.example.invalid', true, 'Example cleanser 473 ml | Al Mina Pharmacy', 'Description', '/products/example--PD1');
  assert.equal(metadata.title, 'Example cleanser 473 ml');
  assert.equal(metadata.openGraph?.title, 'Example cleanser 473 ml | Al Mina Pharmacy');
  assert.equal(metadata.twitter?.title, 'Example cleanser 473 ml | Al Mina Pharmacy');
});
test('JSON-LD cannot terminate its script; catalog prices, images, availability and policies match the visible page', () => {
  const product = { _id: 'b'.repeat(24), product_id: 'PD1', name: '</script><script>alert(1)</script>', productType: 'general' as const,
    price: 25, sale: true, salePrice: 20, stock: 4, description: 'Real description', category: { _id: 'a'.repeat(24), name: 'Skin care' } };
  const data = productData('https://shop.example.invalid', product, ['https://cdn.example.invalid/product.jpg'], [], {}, null);
  const json = serializeJsonLd(data);
  assert.ok(!json.includes('<'));
  assert.deepEqual(JSON.parse(json), data);
  assert.equal(data.offers.price, '20.00');
  assert.equal(data.offers.priceCurrency, 'AED');
  assert.equal(data.offers.availability, 'https://schema.org/InStock');
  assert.equal(data.offers.hasMerchantReturnPolicy.merchantReturnDays, 7);
  assert.equal(data.offers.hasMerchantReturnPolicy.returnPolicyCountry, 'AE');
  assert.ok(!('shippingDetails' in data.offers));
  assert.deepEqual(data.image, ['https://cdn.example.invalid/product.jpg']);
  assert.equal(productData('https://shop.example.invalid', { ...product, salePrice: 0 }, []).offers.price, '0.00');
  assert.equal(productData('https://shop.example.invalid', { ...product, sale: false }, []).offers.price, '25.00');
  assert.equal(productData('https://shop.example.invalid', product, []).image, undefined);
  assert.equal(productData('https://shop.example.invalid', product, ['/product-placeholder.svg']).image, undefined);
  assert.ok(!('aggregateRating' in data));
  assert.equal(breadcrumbData('https://shop.example.invalid', [{ name: 'Home', path: '/' }]).itemListElement[0]!.position, 1);
});

test('merchant return and live shipping policy produce valid Offer fields', () => {
  const policy = { currency: 'AED', minimumOrderMinor: 0, vatMode: 'inclusive', vatRateBps: 500,
    delivery: [{ emirate: 'Ras Al Khaimah', feeMinor: 1000, freeAboveMinor: 10000 }] } satisfies ShippingPolicy;
  assert.equal(formatAedMinor(1000), 'AED 10.00');
  assert.equal(lowestDeliveryFeeMinor(policy), 1000);
  const regional = { ...policy, delivery: [{ emirate: 'Ras al-Khaimah', feeMinor: 0 }, { emirate: 'Dubai', feeMinor: 2100 }] };
  assert.equal(countryDeliveryFeeMinor(regional), 2100);
  assert.equal(shippingDetailsData(regional)!.shippingRate.value, '21.00');
  assert.equal(lowestDeliveryFeeMinor(null), null);
  assert.equal(merchantReturnPolicyData('https://shop.example.invalid').merchantReturnLink, 'https://shop.example.invalid/returns');
  const shipping = shippingDetailsData(policy)!;
  assert.equal(shipping.shippingRate.value, '10.00');
  assert.equal(shipping.shippingRate.currency, 'AED');
  assert.equal(shipping.shippingDestination.addressCountry, 'AE');
  assert.equal(shipping.deliveryTime.transitTime.maxValue, 5);
  assert.equal(shipping.deliveryTime.handlingTime.maxValue, 1);
  const product = { _id: 'b'.repeat(24), product_id: 'PD1', name: 'Daily care', productType: 'general' as const, price: 25, stock: 0, category: { _id: 'a'.repeat(24), name: 'Skin care' } };
  const data = productData('https://shop.example.invalid', product, [], [], {}, policy);
  assert.deepEqual(data.offers.shippingDetails, shipping);
  assert.equal(data.offers.availability, 'https://schema.org/OutOfStock');
  assert.equal(shippingDetailsData(null), null);
  const medicine = productData('https://shop.example.invalid', { ...product, productType: 'otc' }, [], [], {}, policy);
  assert.equal(medicine.offers.hasMerchantReturnPolicy.returnPolicyCategory, 'https://schema.org/MerchantReturnNotPermitted');
  assert.ok(!('merchantReturnDays' in medicine.offers.hasMerchantReturnPolicy));
  assert.ok(!('returnMethod' in medicine.offers.hasMerchantReturnPolicy));
});

test('review markup only appears for real approved reviews', () => {
  assert.equal(aggregateRatingData(null), null);
  assert.equal(aggregateRatingData({ items: [], ratingCount: 0, average: null }), null);
  assert.deepEqual(aggregateRatingData({ items: [], ratingCount: 3, average: 4.7 }), {
    aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.7, reviewCount: 3, bestRating: 5, worstRating: 1 },
  });
  const reviews = reviewListData({ ratingCount: 1, average: 5, items: [{ rating: 5, displayName: 'A customer',
    title: 'Helpful', body: 'Arrived as expected.', createdAt: '2026-10-01T10:00:00.000Z', verifiedPurchase: true }] });
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0]!.author.name, 'A customer');
  assert.equal(reviews[0]!.reviewRating.ratingValue, 5);
  assert.equal(reviews[0]!.datePublished, '2026-10-01T10:00:00.000Z');
});
test('replacement mappings reject cycles, chains, unsafe targets and malformed JSON', () => {
  assert.deepEqual(readWebEnvironment({ STOREFRONT_PRODUCT_REPLACEMENTS: '{"PD2":"PD1"}' }).STOREFRONT_PRODUCT_REPLACEMENTS, { PD2: 'PD1' });
  for (const map of ['oops', '[]', '{"PD1":"PD1"}', '{"PD1":"PD2","PD2":"PD3"}', '{"PD1":"https://evil.invalid"}']) {
    assert.throws(() => readWebEnvironment({ STOREFRONT_PRODUCT_REPLACEMENTS: map }));
  }
});
test('sitemap database query accepts only scoped pagination', () => {
  assert.deepEqual(sitemapQuerySchema.parse({ kind: 'products' }), { kind: 'products' });
  for (const query of [{ kind: 'orders' }, { kind: 'products', filter: '{}' }, { kind: 'categories', cursor: ['one', 'two'] }, { kind: 'products', cursor: '$where' }]) {
    assert.equal(sitemapQuerySchema.safeParse(query).success, false);
  }
});

test('Merchant Center auto-tagging preserves indexability and a clean canonical', () => {
  assert.equal(hasDuplicateQuery({srsltid:'synthetic-click'}), false);
  const tagged = pageMetadata('https://shop.invalid', true, 'Product', 'Description', '/products/example--PD1', {srsltid:'synthetic-click'});
  assert.deepEqual(tagged.alternates, {canonical:'https://shop.invalid/products/example--PD1'});
  assert.equal((tagged.robots as {index:boolean}).index, true);
  assert.equal(hasDuplicateQuery({srsltid:'synthetic-click', q:'private search'}), true);
});

test('WebSite schema names the site without a search action pointing at the robots-blocked /search page', () => {
  const data = websiteData('https://shop.example.invalid');
  assert.equal(data['@id'], 'https://shop.example.invalid/#website');
  assert.ok(!('potentialAction' in data));
  assert.ok(!serializeJsonLd(data).includes('/search'));
});

test('licence, address and branches are marked up only from verified records', () => {
  const origin = 'https://shop.example.invalid';
  const read = (value: unknown) => JSON.parse(serializeJsonLd(value));
  const profile = { verified: false, licence: 'TEST-LICENCE', address: 'Test Street' };
  const hidden = read(organizationData(origin, profile));
  assert.ok(!hidden.hasCredential && !hidden.address.streetAddress);
  assert.ok(hidden.hasMap);
  const shown = read(organizationData(origin, { ...profile, verified: true }));
  assert.equal(shown.hasCredential.identifier, 'TEST-LICENCE');
  assert.equal(shown.address.streetAddress, 'Test Street');
  const branch = { name: 'Branch', phone: '+971500000000', address: 'Test Street', mapUrl: '', areas: [], verified: true };
  const items = [branch, { ...branch, verified: false }, { ...branch, address: '' }];
  assert.deepEqual(branchData(origin, { verified: false, items }), []);
  assert.deepEqual(branchData(origin, null), []);
  const nodes = read(branchData(origin, { verified: true, items }));
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0]['@type'], 'Pharmacy');
  assert.equal(nodes[0].parentOrganization['@id'], origin + '/#organization');
  assert.ok(!('aggregateRating' in nodes[0]) && !('openingHours' in nodes[0]));
});

test('the struck-through price appears only when the page shows one', () => {
  const product = { _id: 'b'.repeat(24), product_id: 'PD1', name: 'Cleanser', productType: 'general' as const,
    price: 25, sale: true, salePrice: 20, stock: 4, category: { _id: 'a'.repeat(24), name: 'Skin care' } };
  const spec = (change: Partial<typeof product>) =>
    JSON.parse(serializeJsonLd(productData('https://shop.example.invalid', { ...product, ...change }, []))).offers.priceSpecification;
  assert.equal(spec({}).price, '25.00');
  assert.equal(spec({}).priceType, 'https://schema.org/StrikethroughPrice');
  assert.equal(spec({ sale: false }), undefined);
  assert.equal(spec({ salePrice: 25 }), undefined);
  assert.equal(spec({ salePrice: 30 }), undefined);
});

test('product titles and descriptions are built from real fields and drop boilerplate', async () => {
  const { productTitle, productDescription, seoProductName } = await import('../apps/web/src/lib/seo-copy');
  assert.equal(seoProductName('CeraVe Thera Hand Cream Frg Free 85 g'), 'CeraVe Therapeutic Hand Cream Fragrance Free 85 g');
  assert.equal(productTitle('CeraVe Thera Hand Cream Frg Free 85 g', '85 g'), 'Buy CeraVe Therapeutic Hand Cream Fragrance Free 85 g Online');
  assert.equal(productTitle('Panadol Extra 24 Tablets'), 'Buy Panadol Extra 24 Tablets Online in UAE');
  assert.equal(productTitle('Plain name', '', 'Custom staff title | Al Mina Pharmacy'), 'Custom staff title');
  assert.equal(productTitle('Plain name', '', 'Plain name | Al Mina Pharmacy'), 'Buy Plain name Online in UAE');
  for (const boiler of ['View pack details and shop with Al Mina Pharmacy in Ras Al Khaimah.', 'Davey licorice-root hand cream, 100 g. View pack details and shop with Al Mina Pharmacy in Ras Al Khaimah.', 'View product details at Al Mina Pharmacy, Ras Al Khaimah, UAE. More text to pass the length gate.'])
    assert.match(productDescription({ name: 'Cream', category: 'Skin', staff: boiler }), /^Buy Cream online/);
  assert.equal(productTitle('CeraVe Hand Cream 85 g', '', 'CeraVe Hand Cream  85g | Al Mina Pharmacy'), 'Buy CeraVe Hand Cream 85 g Online in UAE');
  // An imported abbreviation says less than the name, so it does not win (production title was "Nf Vigormax Plus 60 S").
  assert.equal(productTitle('Natural Fervor Vigormax Plus Performance Enhancing Capsules For Men 60s', '', 'Nf Vigormax Plus 60 S | Al Mina Pharmacy'),
    'Natural Fervor Vigormax Plus Performance Enhancing Capsules For Men 60s');
  // A staff title that adds words the name lacks is still kept.
  assert.equal(productTitle('Plain name', '', 'Best cream for UAE skin | Al Mina Pharmacy'), 'Best cream for UAE skin');
  const generic = 'CeraVe Thera Hand Cream Frg Free 85 g. View the listed size, model and pack details and order from Al Mina Pharmacy in Ras Al Khaimah.';
  const built = productDescription({ name: 'CeraVe Thera Hand Cream Frg Free 85 g', brand: 'CeraVe', category: 'Hand Care', optionLabel: '85 g', staff: generic });
  assert.ok(!/listed size/i.test(built));
  assert.match(built, /Therapeutic Hand Cream Fragrance Free/);
  assert.match(built, /Ras Al Khaimah/);
  assert.ok(built.length <= 160);
  const staff = 'A pharmacist-written description of this moisturiser that is specific, useful and long enough to keep as written.';
  assert.equal(productDescription({ name: 'X', category: 'Y', staff }), staff);
  assert.ok(productDescription({ name: 'N'.repeat(300), category: 'Y' }).length <= 160);
});

test('local pages: public paths, branch data and Google Maps links agree', async () => {
  const { localBranches, localAreas, localPaths, branchMapsUrl, branchBySlug } = await import('../apps/web/src/lib/local-seo');
  const { localBranchData, faqData, organizationData: org } = await import('../apps/web/src/lib/seo');
  for (const path of localPaths) assert.ok(isPublicPath(path), path);
  assert.equal(isPublicPath('/ras-al-khaimah/not-a-page'), false);
  assert.equal(new Set(localPaths).size, localPaths.length);
  // Feature IDs read from the owner's four Google Maps links; the CID is the second half in decimal.
  const features: Record<string, string> = { 'jazeera-al-hamra': 'c3e3f4a5b77d8d53', 'sheikh-saqr-city': '66b9394f5b7b5ad2', 'al-hudeeba': '8b8618f0d0e15f74', 'al-hamra-jazeera-smart': 'dc9798ae0d1a08f7' };
  for (const branch of localBranches) {
    assert.equal(BigInt(branch.cid), BigInt('0x' + features[branch.slug]), branch.slug);
    assert.equal(branchMapsUrl(branch), `https://www.google.com/maps?cid=${branch.cid}`);
    assert.match(branch.phone, /^\+971\d{8,9}$/);
    assert.ok(branch.lat > 25.6 && branch.lat < 26 && branch.lng > 55.7 && branch.lng < 56.1);
    const node = localBranchData('https://shop.example.invalid', branch);
    assert.equal(node['@type'], 'Pharmacy');
    assert.equal(node.name, branch.listedName);
    assert.equal(node.telephone, branch.phone);
    assert.equal(node.hasMap, branchMapsUrl(branch));
    assert.ok(!('aggregateRating' in node) && !('openingHours' in node));
    assert.equal(node.geo.latitude, branch.lat);
  }
  for (const area of localAreas) {
    assert.ok(area.branches.length > 0 && area.branches.every(slug => branchBySlug(slug)), area.slug);
    assert.ok(area.description.length <= 170, area.slug);
    assert.equal(faqData(area.faqs.map(item => ({ question: item.q, answer: item.a })))?.mainEntity.length, area.faqs.length);
  }
  const node = org('https://shop.example.invalid', null) as { subOrganization: { '@id': string }[]; sameAs: string[] };
  assert.equal(node.subOrganization.length, 4);
  assert.deepEqual(node.sameAs, [branchMapsUrl(localBranches[0]!)]);
});

test('Arabic local pages: every page has complete Arabic copy, an indexable /ar address and a language twin', async () => {
  const { localBranches, localAreas, localPaths, arabicLocalPaths, otherAreas, otherAreasAr } = await import('../apps/web/src/lib/local-seo');
  const { localCounterpart } = await import('../apps/web/src/lib/local-counterpart');
  const arabic = /[\u0600-\u06FF]/;
  assert.equal(arabicLocalPaths.length, localPaths.length);
  for (const [i, path] of arabicLocalPaths.entries()) {
    assert.equal(path, '/ar' + localPaths[i]);
    assert.ok(isPublicPath(path), path);
    assert.equal(localCounterpart(localPaths[i]!, 'ar'), path);
    assert.equal(localCounterpart(path, 'en'), localPaths[i]);
  }
  assert.equal(isPublicPath('/ar/ras-al-khaimah/not-a-page'), false);
  // Other pages keep their address; the language preference alone changes them.
  for (const path of ['/', '/products', '/ar/shop/skin-care', '/ras-al-khaimahx']) {
    assert.equal(localCounterpart(path, 'ar'), null, path);
    assert.equal(localCounterpart(path, 'en'), null, path);
  }
  assert.equal(otherAreasAr.length, otherAreas.length);
  for (const branch of localBranches) {
    // Google listing names stay as listed; only the main branch, whose listing is the pharmacy's own name, is named in Arabic.
    assert.equal(branch.ar.name, branch.listedName === 'Al Mina Pharmacy' ? 'صيدلية الميناء' : branch.listedName, branch.slug);
    for (const text of [branch.ar.area, branch.ar.address, branch.ar.intro, ...branch.ar.serves]) assert.match(text, arabic, branch.slug);
    assert.equal(branch.ar.serves.length, branch.serves.length, branch.slug);
  }
  for (const area of localAreas) {
    const { ar } = area;
    for (const text of [ar.name, ar.title, ar.description, ar.lead, ...ar.paragraphs, ...ar.landmarks, ...ar.faqs.flatMap(item => [item.q, item.a])]) assert.match(text, arabic, area.slug);
    assert.equal(ar.faqs.length, area.faqs.length, area.slug);
    assert.equal(ar.paragraphs.length, area.paragraphs.length, area.slug);
    assert.ok(ar.description.length <= 170, area.slug);
    // The English pages' promises carry over unchanged: confirm with the branch, totals at checkout.
    assert.ok(ar.paragraphs.some(text => text.includes('عند إتمام الطلب')), area.slug);
  }
});

test('link-preview image defaults to the branded card, product photos still win', () => {
  const plain = pageMetadata('https://shop.example.invalid', true, 'About', 'D', '/about');
  assert.equal((plain.openGraph?.images as { url: string; width: number }[])[0]?.url, 'https://shop.example.invalid/og/default');
  assert.equal((plain.openGraph?.images as { width: number }[])[0]?.width, 1200);
  const product = pageMetadata('https://shop.example.invalid', true, 'P', 'D', '/products/p--PD1', {}, 'https://cdn.example.invalid/p.jpg');
  assert.equal((product.openGraph?.images as { url: string }[])[0]?.url, 'https://cdn.example.invalid/p.jpg');
});
