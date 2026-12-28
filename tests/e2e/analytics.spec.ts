import { fillDetails, test, expect, customer, reset, productId, commerceOrigin } from './fixtures';
import type { Page } from '@playwright/test';
import { gunzipSync } from 'node:zlib';

const origin = 'http://127.0.0.1:4750';
const key = 'almina.optional-usage.v4';
type Sent = { event: string; properties: Record<string, unknown> };
// The SDK ignores automated browsers, so these cases present an ordinary one.
test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
test.beforeEach(async ({ request }) => { await reset(request); });

/** Stands in for the provider and keeps every body it would have received. */
async function provider(page: Page) {
  const bodies: string[] = [], events: Sent[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    // Headless Chromium also announces itself through the client-hint brands.
    Object.defineProperty(navigator, 'userAgentData', { get: () => undefined });
  });
  await page.route('https://analytics.example.invalid/**', async route => {
    // After the project settings arrive the SDK compresses what it sends, as it does in production.
    const buffer = route.request().postDataBuffer();
    const raw = buffer && buffer[0] === 0x1f && buffer[1] === 0x8b ? gunzipSync(buffer).toString('utf8') : route.request().postData() ?? '';
    bodies.push(`${route.request().url()} ${raw}`);
    const text = raw.startsWith('data=') ? decodeURIComponent(raw.slice(5).split('&')[0]!) : raw;
    if (text) {
      const parsed = JSON.parse(text.startsWith('{') || text.startsWith('[') ? text : Buffer.from(text, 'base64').toString('utf8'));
      events.push(...(Array.isArray(parsed) ? parsed : parsed.batch ?? [parsed]));
    }
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' }, contentType: 'application/json', body: '{"status":1}' });
  });
  const named = (name: string) => events.filter(item => item.event === name);
  const arrives = (name: string, count = 1) => expect.poll(() => named(name).length, { message: name }).toBeGreaterThanOrEqual(count);
  return { bodies, events, named, arrives };
}
const deviceKeys = (page: Page) => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage), ...document.cookie.split(';').map(part => part.trim().split('=')[0]!)].filter(name => /^(ph_|__ph)/.test(name)));

async function products(page: Page) {
  const response = await page.request.post(commerceOrigin + '/__fixture/products', { data: { products: [
    { name: 'Gentle Lotion', brand: 'Calm', productType: 'general', description: 'Synthetic', categoryName: 'Skin Care' },
    { name: 'Insulin Pen', brand: 'Medico', productType: 'otc', description: 'Synthetic' },
    { name: 'Quiet Pack', brand: 'Discreet', productType: 'general', description: 'Synthetic', categoryName: 'Condoms' },
    { name: 'Allergy Tablets', brand: 'Relief', productType: 'otc', description: 'Synthetic', categoryName: 'Self Medications' },
  ] } });
  const { productIds } = await response.json() as { productIds: string[] };
  return { general: `${origin}/products/gentle-lotion--${productIds[0]}`, medicine: `${origin}/products/insulin-pen--${productIds[1]}`,
    sensitive: `${origin}/products/quiet-pack--${productIds[2]}`,
    otc: `${origin}/products/allergy-tablets--${productIds[3]}` };
}

test('before a choice, counting is anonymous, stores nothing and never names medicines or searches; general products are named', async ({ page }) => {
  const sent = await provider(page), pages = await products(page);
  await page.goto(`${pages.general}?utm_source=newsletter&q=metformin`);
  await expect(page.getByRole('region', { name: 'Cookie consent' })).toBeVisible();
  await sent.arrives('product_viewed');
  expect(sent.named('product_viewed')[0]!.properties).toMatchObject({ product_name: 'Gentle Lotion', $cookieless_mode: true, $pathname: '/products/:product', utm_source: 'newsletter' });
  await page.goto(pages.medicine);
  await sent.arrives('product_viewed', 2);
  expect(sent.named('product_viewed')[1]!.properties.product_name).toBeUndefined();
  expect(sent.named('product_viewed')[1]!.properties.product_id).toBeUndefined();
  await page.getByRole('button', { name: 'Add to cart: Insulin Pen' }).first().click();
  await sent.arrives('product_added_to_cart');
  expect(sent.named('product_added_to_cart')[0]!.properties).toMatchObject({ quantity: 1 });
  expect(sent.named('product_added_to_cart')[0]!.properties.product_name).toBeUndefined();
  await page.goto(pages.sensitive);
  await sent.arrives('product_viewed', 3);
  // Owner decision, 6 Dec 2026: general-sale products are named in every category, sensitive ones included.
  expect(sent.named('product_viewed')[2]!.properties).toMatchObject({ product_name: 'Quiet Pack', product_category: 'Condoms' });
  await page.goto(pages.otc);
  await sent.arrives('product_viewed', 4);
  expect(sent.named('product_viewed')[3]!.properties.product_name).toBeUndefined();
  await page.goto(`${origin}/search?q=insulin+pen`);
  await sent.arrives('search_performed');
  await page.goto(`${origin}/search?q=allergy`);
  await sent.arrives('search_performed', 2);
  expect(sent.named('search_performed')[1]!.properties.search_term).toBeUndefined();
  for (const item of sent.events) expect(item.properties.$cookieless_mode).toBe(true);
  expect(await deviceKeys(page)).toEqual([]);
  const wire = sent.bodies.join('\n').toLowerCase();
  for (const secret of ['insulin', 'metformin', 'medico', 'allergy', 'relief', 'gentle-lotion']) expect(wire).not.toContain(secret);
});

test('with permission, medicine names and search words are sent but contact details typed as a search are not', async ({ page }) => {
  const sent = await provider(page), pages = await products(page);
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, 'allowed'), key);
  await page.goto(pages.otc);
  await sent.arrives('product_viewed');
  expect(sent.named('product_viewed')[0]!.properties).toMatchObject({ product_name: 'Allergy Tablets' });
  for (const [index, query] of ['lotion', 'insulin', '0501234567'].entries()) {
    await page.goto(`${origin}/search?q=${query}`);
    await sent.arrives('search_performed', index + 1);
  }
  expect(sent.named('search_performed').map(item => item.properties.search_term)).toEqual(['lotion', 'insulin', undefined]);
});

test('opening a search result and starting checkout are counted', async ({ page }) => {
  const sent = await provider(page), pages = await products(page);
  await page.goto(`${origin}/search?q=lotion`);
  await page.locator('.catalog-results a[href*="gentle-lotion"]').first().click();
  await sent.arrives('search_result_clicked');
  expect(sent.named('search_result_clicked')[0]!.properties).toMatchObject({ product_name: 'Gentle Lotion', position: 1 });
  await page.goto(pages.general);
  await page.getByRole('button', { name: 'Add to cart: Gentle Lotion' }).first().click();
  await sent.arrives('product_added_to_cart');
  await page.goto(`${origin}/cart`);
  await sent.arrives('cart_viewed');
  expect(sent.named('cart_viewed')).toHaveLength(1);
  expect(sent.named('cart_viewed')[0]!.properties).toMatchObject({ item_count: 1 });
  // The sign-in step is not a started checkout; the form behind it is.
  await page.goto(`${origin}/checkout?guest=1`);
  await sent.arrives('checkout_started');
  expect(sent.named('checkout_started')).toHaveLength(1);
  expect(sent.named('checkout_started')[0]!.properties).toMatchObject({ item_count: 1 });
  for (const item of sent.events) expect(JSON.stringify(item.properties)).not.toContain('q=lotion');
});

test('with permission the project settings are read and the visit is recorded, with typing masked', async ({ page }) => {
  const sent = await provider(page), pages = await products(page);
  const settings: string[] = [];
  // Registered after the provider, so it answers first: the project has replay switched on.
  await page.route(/https:\/\/analytics\.example\.invalid\/array\/[^/]+\/config/, async route => {
    settings.push(route.request().url());
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': origin }, contentType: 'application/json',
      body: JSON.stringify({ sessionRecording: { endpoint: '/s/' }, hasFeatureFlags: false }) });
  });
  await page.goto(pages.general);
  await page.getByRole('region', { name: 'Cookie consent' }).getByRole('button', { name: 'Accept all', exact: true }).click();
  await expect.poll(() => settings.length).toBeGreaterThan(0);
  // The SDK uploads nothing until the visitor interacts after the recorder starts.
  await expect(async () => { await page.mouse.move(40, 300); await page.mouse.wheel(0, 200); await page.mouse.move(300, 400);
    expect(sent.named('$snapshot').length).toBeGreaterThan(0); }).toPass({ timeout: 20_000 });
  expect(sent.bodies.some(body => body.includes('/flags'))).toBe(false);
  // The recorder comes with the page: nothing is fetched from the provider's script host.
  expect(sent.bodies.some(body => body.includes('/static/'))).toBe(false);
});

test('permission adds a stored identifier and withdrawing it removes the identifier', async ({ page }) => {
  const sent = await provider(page), pages = await products(page);
  await page.goto(pages.general);
  await sent.arrives('product_viewed');
  await page.getByRole('region', { name: 'Cookie consent' }).getByRole('button', { name: 'Accept all', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Cookie consent' })).toHaveCount(0);
  await expect.poll(() => deviceKeys(page)).not.toEqual([]);
  const before = sent.events.length;
  await page.getByRole('link', { name: 'Privacy policy' }).first().click();
  await expect.poll(() => sent.events.slice(before).filter(item => item.event === '$pageview' && item.properties.$pathname === '/privacy').length).toBeGreaterThan(0);
  const identified = sent.events.slice(before).find(item => item.properties.$pathname === '/privacy')!;
  expect(identified.properties.$cookieless_mode).toBeUndefined();
  await page.getByRole('button', { name: 'Cookie settings', exact: true }).click();
  await page.getByRole('region', { name: 'Cookie settings' }).getByRole('button', { name: 'Reject optional', exact: true }).click();
  await expect.poll(() => deviceKeys(page)).toEqual([]);
  const withdrawn = sent.events.length;
  await page.getByRole('link', { name: 'Al Mina Pharmacy home' }).first().click();
  await expect.poll(() => sent.events.length).toBeGreaterThan(withdrawn);
  for (const item of sent.events.slice(withdrawn)) expect(item.properties.$cookieless_mode).toBe(true);
  expect(await deviceKeys(page)).toEqual([]);
});

test('customizing starts with analytics off, and only a switched-on choice stores anything', async ({ page }) => {
  const sent = await provider(page), pages = await products(page);
  await page.goto(pages.general);
  const banner = page.getByRole('region', { name: 'Cookie consent' });
  await expect(banner.getByRole('heading', { name: 'Your privacy matters' })).toBeVisible();
  await banner.getByRole('button', { name: 'Customize', exact: true }).click();
  await expect(banner).toContainText('We don’t use analytics to collect your prescription documents, contact details or card details.');
  // The popup names no provider; the privacy policy does.
  await expect(banner).not.toContainText('PostHog');
  await expect(banner).toContainText('Always active');
  const analytics = banner.getByRole('switch', { name: 'Analytics' });
  await expect(analytics).not.toBeChecked();
  expect(await deviceKeys(page)).toEqual([]);
  await banner.getByRole('button', { name: 'Save my choices', exact: true }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe('declined');
  await page.evaluate(() => { localStorage.clear(); window.dispatchEvent(new Event('almina-usage-change')); });
  await analytics.check();
  await banner.getByRole('button', { name: 'Save my choices', exact: true }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe('allowed');
  await expect.poll(() => sent.bodies.length).toBeGreaterThan(0);
  await page.goto(origin + '/privacy');
  await expect(page.getByRole('article')).toContainText('PostHog');
});

/** Stands in for Google: the tag is never fetched, so the queue it would read is inspected instead. */
async function google(page: Page) {
  const requests: string[] = [];
  await page.route(/googletagmanager\.com|google-analytics\.com/, async route => {
    requests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  const queue = () => page.evaluate(() => JSON.stringify(((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map(entry => Array.from(entry))));
  return { requests, queue };
}

test('Google Analytics loads only after permission and receives cleaned addresses and product names, never search words in the address', async ({ page }) => {
  await provider(page);
  const tag = await google(page), pages = await products(page);
  await page.goto(pages.medicine);
  const banner = page.getByRole('region', { name: 'Cookie consent' });
  await expect(banner).toBeVisible();
  await page.waitForTimeout(1000);
  expect(tag.requests).toEqual([]);
  await banner.getByRole('button', { name: 'Accept all', exact: true }).click();
  await expect.poll(() => tag.requests.length).toBe(1);
  expect(tag.requests[0]).toContain('/gtag/js?id=G-SYNTHETIC0');
  await expect.poll(tag.queue).toContain('page_view');
  await page.getByRole('button', { name: 'Add to cart: Insulin Pen' }).first().click();
  await expect.poll(tag.queue).toContain('add_to_cart');
  const queued = await tag.queue();
  expect(queued).toContain('/products/');
  expect(queued).toContain('Insulin Pen');
  expect(queued).not.toContain('?q=');
  await page.getByRole('link', { name: 'Privacy policy' }).first().click();
  await expect(page.getByRole('article')).toContainText('Google Analytics');
});

test('in advanced consent mode Google gets cookieless pings before a choice, without medicine names, and storage only after Accept', async ({ page }) => {
  const tag = await google(page), pages = await products(page);
  const advanced = pages.medicine.replace(origin, 'http://127.0.0.1:4751');
  const views = async () => (JSON.parse(await tag.queue()) as unknown[][]).filter(([kind, name]) => kind === 'event' && name === 'page_view').length;
  await page.goto(advanced);
  const banner = page.getByRole('region', { name: 'Cookie consent' });
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Customize', exact: true }).click();
  await expect(banner).toContainText('storing nothing on your device');
  await expect.poll(() => tag.requests.length).toBe(1);
  await expect.poll(views).toBe(1);
  const before = await tag.queue();
  expect(before).toContain('["consent","default",{"ad_storage":"denied","ad_user_data":"denied","ad_personalization":"denied","analytics_storage":"denied"}]');
  expect(before).not.toContain('"granted"');
  expect(before).not.toContain('Insulin Pen');
  await banner.getByRole('button', { name: 'Accept all', exact: true }).click();
  await expect(banner).toHaveCount(0);
  expect(await views()).toBe(1);
  await page.getByRole('button', { name: 'Add to cart: Insulin Pen' }).first().click();
  await expect.poll(tag.queue).toContain('Insulin Pen');
  // The permission travels with the next event, always ahead of anything that names a product.
  const after = await tag.queue(), granted = after.indexOf('["consent","update",{"analytics_storage":"granted"}]');
  expect(granted).toBeGreaterThan(-1);
  expect(granted).toBeLessThan(after.indexOf('Insulin Pen'));
  await page.goto('http://127.0.0.1:4751/privacy');
  await expect(page.getByRole('article')).toContainText('consent mode');
});

test('a browser privacy signal and staff screens send nothing', async ({ page }) => {
  const sent = await provider(page);
  const scripts: Promise<string>[] = [];
  page.on('response', response => { if (response.url().endsWith('.js')) scripts.push(response.text().catch(() => '')); });
  await page.goto(origin + '/admin/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await page.addInitScript(storageKey => { localStorage.setItem(storageKey, 'allowed'); Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }); }, key);
  await page.goto(origin + '/cart');
  await expect(page.getByText('Optional analytics: off.', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cookie consent' })).toHaveCount(0);
  await page.waitForTimeout(3000);
  expect(sent.bodies).toEqual([]);
  // The SDK itself is not even downloaded.
  expect((await Promise.all(scripts)).filter(source => source.includes('"posthog-js"'))).toEqual([]);
});

test('a confirmed order reports value and size without customer or order details', async ({ page }) => {
  const sent = await provider(page);
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, 'allowed'), key);
  await page.goto(origin + '/checkout?guest=1');
  await page.evaluate(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 2 }])), productId);
  await page.reload();
  await fillDetails(page);
  const review = page.getByRole('button', { name: 'Review order', exact: true });
  if (await review.isVisible()) await review.click(); else await page.getByRole('button', { name: 'Continue to payment', exact: true }).click();
  await page.getByRole('button', { name: 'Place order — AED 40.00', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order received' })).toBeVisible();
  await sent.arrives('checkout_confirmed');
  expect(sent.named('checkout_confirmed')[0]!.properties).toMatchObject({ value_aed: 40, item_count: 2, payment_method: 'cash' });
  const wire = sent.bodies.join('\n');
  for (const secret of [customer.email, customer.mobile, customer.mobile.slice(1), customer.address, 'Synthetic care product', 'OD']) {
    if (secret === 'OD') expect(wire).not.toMatch(/OD\d+/); else expect(wire).not.toContain(secret);
  }
});

for (const width of [360, 412, 1280]) test(`the choice bar fits at ${width}px without covering the basket`, async ({ page }) => {
  await provider(page);
  await page.setViewportSize({ width, height: 800 });
  await page.addInitScript(id => localStorage.setItem('almina.cart.v1', JSON.stringify([{ id, quantity: 1 }])), productId);
  await page.goto(origin + '/products');
  const banner = page.getByRole('region', { name: 'Cookie consent' });
  await expect(banner).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const box = (await banner.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  // One short question, not a page of text, and refusing is exactly as easy as accepting.
  // Phones get one slim row: anything taller hid the price and the Add button from people arriving from an advert.
  expect(box.height).toBeLessThanOrEqual(width < 900 ? 64 : 150);
  // Read together: the banner may still be rising into place.
  const [accept, reject] = await banner.getByRole('button', { name: /^(Accept all|Reject optional)$/ }).evaluateAll(buttons => buttons.map(button => {
    const { width: w, height: h, y } = button.getBoundingClientRect(); return { w: Math.round(w), h: Math.round(h), y: Math.round(y) };
  }));
  expect(accept).toBeTruthy();
  expect(accept).toEqual(reject);
  if (width < 900) expect(accept!.h).toBeGreaterThanOrEqual(44);
  const basket = page.locator('.qc-cart-bar');
  // It rests low: just above the basket bar on phones, near the bottom edge on wider screens.
  const clearance = async () => {
    const popup = (await banner.boundingBox())!, floor = width < 900 ? (await basket.boundingBox())!.y : 800;
    return floor - (popup.y + popup.height);
  };
  await expect.poll(clearance).toBeGreaterThanOrEqual(0);
  await expect.poll(clearance).toBeLessThanOrEqual(26);
  await page.screenshot({ path: `.verification-results/analytics-banner-${width}.png` });
  await banner.getByRole('button', { name: width < 900 ? 'Details' : 'Customize', exact: true }).click();
  await expect(banner).toContainText('Always active'); await expect(banner.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
  expect((await banner.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await expect.poll(clearance).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: `.verification-results/analytics-banner-custom-${width}.png` });
  await page.reload();
  await banner.getByRole('button', { name: 'Reject optional', exact: true }).click();
  await expect(banner).toHaveCount(0);
});

test('the choice is offered in Arabic, right to left', async ({ page }) => {
  await provider(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.context().addCookies([{ name: 'almina_lang', value: 'ar', url: origin }]);
  await page.goto(origin + '/products');
  const banner = page.getByRole('region', { name: 'الموافقة على ملفات تعريف الارتباط' });
  await expect(banner.getByRole('button', { name: 'رفض الاختيارية', exact: true })).toBeVisible();
  // Without a basket bar it sits on the tab bar.
  // The banner rises into place, so wait for it to settle.
  await expect.poll(async () => {
    const popup = (await banner.boundingBox())!, tabs = (await page.locator('.mobile-nav').boundingBox())!;
    return Math.abs(tabs.y - (popup.y + popup.height));
  }).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: '.verification-results/analytics-banner-ar.png' });
});

for (const lang of ['en', 'ar']) for (const [width, height] of [[360, 640], [360, 680], [390, 664], [412, 760]] as const) test(`at ${width}x${height} in ${lang} the cookie question leaves the price and the Add button in view`, async ({ page }) => {
  await provider(page);
  const pages = await products(page);
  await page.setViewportSize({ width, height });
  await page.context().addCookies([{ name: 'almina_lang', value: lang, url: origin }]);
  await page.goto(pages.general);
  const banner = page.locator('.consent-banner');
  await expect(banner).toBeVisible();
  const controls = page.locator('.purchase-dock-controls');
  await expect.poll(async () => { const top = (await banner.boundingBox())!.y, buy = (await controls.boundingBox())!; return top - (buy.y + buy.height); }).toBeGreaterThanOrEqual(0);
});

test.describe('a brand new phone visitor', () => {
  // No stored delivery choice: the location sheet opens as it would for a real first visit.
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 800 } });
  for (const path of ['/', '/products/synthetic-care-product--PD0001']) test(`is never asked two things at once on ${path}`, async ({ page }) => {
    await provider(page);
    await page.goto(origin + path);
    const banner = page.getByRole('region', { name: 'Cookie consent' });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `.verification-results/analytics-first-visit${path === '/' ? '-home' : '-product'}.png` });
    const sheet = page.locator('dialog[open]');
    if (path !== '/') { // A product page asks only about cookies; the delivery question waits for the header or checkout.
      await expect(sheet).toHaveCount(0);
      await expect(banner).toBeVisible();
      return;
    }
    await expect(sheet).toHaveCount(1);
    await expect(banner).toBeHidden();
    await page.getByRole('button', { name: 'Browse first', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(banner).toBeVisible();
  });
});
