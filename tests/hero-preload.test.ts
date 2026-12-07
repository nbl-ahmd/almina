import assert from 'node:assert/strict';
import test from 'node:test';

const cloud = 'https://res.cloudinary.com/demo/image/upload/v1/almina/banners/';

type Page = { image: string; mobileImage: string };
async function load() {
  // next/image only checks the configured image hosts outside production, and the test has no next.config.
  Object.assign(process.env, { NODE_ENV: 'production' });
  // The component is JSX and the test project has no JSX setting, so it is loaded by a computed path and typed here.
  const heroBanner = '../apps/web/src/components/hero-banner';
  const [{ createElement }, { renderToStaticMarkup }, { preloadHeroArt }, { bannerPhoneMedia }] = await Promise.all([
    import('react'), import('react-dom/server'), import(heroBanner) as Promise<{ preloadHeroArt: (page: Page | undefined, cloudName?: string) => void }>, import('../apps/web/src/lib/storefront/artwork'),
  ]);
  const page = (mobileImage: string) => ({ image: `${cloud}desktop.webp`, mobileImage }) as Page;
  const render = (art: Page | undefined) => renderToStaticMarkup(createElement(() => { preloadHeroArt(art, 'demo'); return createElement('p', null, 'x'); }));
  return { page, render, bannerPhoneMedia };
}

test('the first slide is announced early, one hint per breakpoint with its own artwork', async () => {
  const { page, render, bannerPhoneMedia } = await load();
  const links = render(page(`${cloud}mobile.webp`)).match(/<link[^>]*as="image"[^>]*>/g) ?? [];
  assert.equal(links.length, 2);
  assert.ok(links.every(link => /fetchPriority="high"/i.test(link)));
  assert.ok(links.some(link => link.includes(`media="${bannerPhoneMedia}"`) && link.includes('mobile.webp')));
  assert.ok(links.some(link => link.includes(`media="not ${bannerPhoneMedia}"`) && link.includes('desktop.webp')));
});

test('one artwork for every screen is announced once, and no slide announces nothing', async () => {
  const { page, render } = await load();
  assert.equal((render(page('')).match(/<link[^>]*as="image"/g) ?? []).length, 1);
  assert.equal((render(undefined).match(/<link/g) ?? []).length, 0);
});
