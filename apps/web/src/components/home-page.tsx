import { Fragment, type ReactNode } from 'react';
import { campaignImageUrl, defaultHomeLayout, sectionLive, withTopSections, type HomeBuiltinKey } from '@almina/contracts';
import { getGrowthPages, getHomeLayout, getHomeLayoutDraft } from '../lib/server/growth';
import { CustomHomeSection, sectionProducts } from './home-sections';
import { SectionStrips, preloadHeroArt } from './hero-banner';
import { getHomepageCampaigns } from '../lib/server/growth';
import { getLocale } from '../lib/server/i18n';
import { shopText as u } from '../lib/i18n-storefront';
import { getWebEnvironment } from '../lib/server/env';
import { RecentlyViewed } from './recently-viewed';
import { WhatsAppButton } from './whatsapp-button';
import { Suspense, cache } from "react";
import Link from './app-link';
import { CatalogLoading } from "./catalog-loading";
import {
  HomeManagedCampaigns,
  HomeBrandStrip,
  HomeCollectionTiles,
  HomeCompactShelf,
  HomeRoutine,
  HomeCategories,
  HomeHero,
  HomeShelf,
  HomeSupport,
} from "./homepage";
import {
  getCategoryArtwork,
  getBanners,
  getCategories,
  getProducts,
  productImage,
} from "../lib/server/catalog";
import { metadataFor } from "../lib/server/seo";
import { siteName, type Query } from "../lib/seo";
import { isSharedRender, settled, tolerant } from "../lib/server/shared-render";
import {
  homeCollections,
  collectionHref,
  catalogueBrands,
  uniqueProducts,
  prioritizeShelf,
} from "../lib/catalog/merchandising";
import { getCollectionProducts } from "../lib/server/collections";

/** Title, description and canonical for the home page, shared by the per-request route and its cacheable twin. */
export function homeMetadata(query: Query = {}) {
  const metadata = metadataFor(
    "Online Pharmacy in UAE & Ras Al Khaimah",
    "Order skincare, baby care, vitamins and health essentials online with UAE delivery. Al Mina Pharmacy has four branches in Ras Al Khaimah.",
    "/",
    query,
  );
  // This page shares its folder with the root layout, whose title template only applies to deeper segments; spell the suffix out.
  return { ...metadata, title: { absolute: `${siteName} | ${metadata.title}` } };
}
// Request-scoped sharing here; the cacheable twin's stored copy is bounded and purged separately (see lib/public-cache.ts).
const featuredProducts = cache(() => getProducts({ featured: true }));
const homepageCampaigns = cache(async () => tolerant(getHomepageCampaigns(await getLocale()), []));

/** The home page, shared by the per-request route and its cacheable twin. `preview` (the saved draft, signed-in admins only) is
 *  never set on the twin. */
export async function HomePage({ preview = false }: { preview?: boolean }) {
  // Start the shelves' reads now: a page that is not stored yet is only sent once all of them have answered.
  void homeReads(preview);
  if (!preview) {
    // The first slide is the largest paint. Announce it from the shell, using the same cached read the slide uses; never wait long
    // (a cached page waits for it, so the stored copy is always the same).
    const campaigns = await (await isSharedRender() ? homepageCampaigns() : Promise.race([homepageCampaigns(), new Promise<never[]>(resolve => setTimeout(() => resolve([]), 300))]));
    preloadHeroArt(campaigns.find(page => page.homepagePlacement === 'hero'), getWebEnvironment().CLOUDINARY_CLOUD_NAME);
  }
  return <div className="home-page flex flex-col gap-6 pb-2 [&_section]:mb-0 md:gap-10">
    <Suspense fallback={<CatalogLoading />}><HomeLead preview={preview} /></Suspense>
    <Suspense fallback={<CatalogLoading showHeading={false} />}><HomeContent preview={preview} /></Suspense>
    <Suspense fallback={null}><WhatsAppButton /></Suspense>
  </div>;
}
// The layout decides the order. Its leading carousel and promo entries render in the first boundary so the top of the page
// appears first; everything else follows with the catalogue.
const homeSections = cache(async (preview: boolean) => {
  const locale = await getLocale();
  const layout = preview ? await getHomeLayoutDraft(locale).then(draft => draft ?? getHomeLayout(locale)) : await getHomeLayout(locale);
  const sections = withTopSections((layout ?? defaultHomeLayout(locale)).sections).filter(section => sectionLive(section));
  let lead = 0;
  while (sections[lead]?.type === 'builtin' && ['promo', 'hero'].includes((sections[lead] as { key: string }).key)) lead++;
  return { layout, lead: sections.slice(0, lead), rest: sections.slice(lead) };
});
// Products of the layout's own shelves, requested as soon as the layout is known instead of after every built-in shelf has answered.
const customShelves = cache(async (preview: boolean) => new Map((await homeSections(preview)).rest.flatMap(section => {
  if (section.type !== 'products') return [];
  const products = sectionProducts(section);
  // The section awaits this promise and reports a failure; until then a rejection must not count as unhandled.
  products.catch(() => {});
  return [[section.id, products] as const];
})));
/** Every read behind the page body, started together. Shared by HomePage (which starts it) and HomeContent (which awaits it). */
const homeReads = cache((preview: boolean) => {
  const reads = getLocale().then(locale => Promise.all([
    settled([
      getCategories(),
      featuredProducts(),
      getProducts(),
      getProducts({ offers: true }),
    ] as const),
    settled(
      homeCollections.map((collection) => getCollectionProducts(collection)),
    ),
    homepageCampaigns(),
    homeSections(preview),
    tolerant(getGrowthPages('brand', locale).then(result => result.items), []),
    customShelves(preview),
    tolerant(isSharedRender().then(getCategoryArtwork), new Map<string, string>()),
  ]));
  // HomeContent awaits the same promise and reports a failure; see customShelves.
  reads.catch(() => {});
  return reads;
});
async function HomeLead({ preview = false }: { preview?: boolean }) {
  const [locale, { lead }] = await Promise.all([getLocale(), homeSections(preview)]);
  return <>
    <h1 className="sr-only">{u(locale, 'Al Mina Pharmacy — health, beauty and everyday care')}</h1>
    {lead.map(section => section.type === 'builtin' && section.key === 'promo' ? <PromoBlock key={section.id} /> : <HeroBlock key={section.id} />)}
  </>;
}
async function PromoBlock() {
  return <SectionStrips pages={await homepageCampaigns()} slot="home-promo" cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME} />;
}
async function HeroBlock() {
  const [banners, campaigns] = await settled([getBanners(await getLocale()), homepageCampaigns()] as const);
  const liveBanners = banners.status === 'fulfilled' ? banners.value : [];
  const liveCampaigns = campaigns.status === 'fulfilled' ? campaigns.value : [];
  // Managed artwork needs no inventory search. Only the fallback hero uses a product.
  const featured = liveBanners.length || liveCampaigns.some(page => page.homepagePlacement === 'hero')
    ? [] : (await tolerant(featuredProducts(), { products: [] })).products;
  return <HomeHero products={featured.filter(product => product.stock > 0)} banners={liveBanners} campaigns={liveCampaigns} />;
}
function categoryRank(name: string) {
  const index = [
    "skincare",
    "vitamins",
    "baby care",
    "oral care",
    "hair care",
    "first aid",
  ].findIndex((label) => name.toLowerCase().includes(label));
  return index < 0 ? 99 : index;
}
async function HomeContent({ preview = false }: { preview?: boolean }) {
  const locale = await getLocale();
  const [catalogue, settledCollections, campaigns, { layout, rest: sections }, brandPages, shelves, categoryArtwork] = await homeReads(preview);
  const collectionResults = settledCollections.map((result) =>
    result.status === "fulfilled" ? result.value : [],
  );
  const categories =
    catalogue[0].status === "fulfilled" ? catalogue[0].value : [];
  const featured =
    catalogue[1].status === "fulfilled" ? catalogue[1].value.products : [];
  const general =
    catalogue[2].status === "fulfilled" ? catalogue[2].value.products : [];
  const offers =
    catalogue[3].status === "fulfilled"
      ? catalogue[3].value.products.filter((product) => product.stock > 0)
      : [];
  const all = uniqueProducts([
    ...offers,
    ...featured,
    ...collectionResults.flat(),
    ...general,
  ]);
  const available = all.filter((product) => product.stock > 0);
  const photoReady = available.filter(
    (product) => productImage(product) !== "/product-placeholder.svg",
  );
  // Prefer a varied first shelf, then fill it from photo-ready inventory.
  const represented = new Set<string>();
  const varied = photoReady.filter((product) => {
    const key =
      product.brand || product.name.split(" ")[0] || product.category._id;
    if (represented.has(key)) return false;
    represented.add(key);
    return true;
  });
  const shelf = uniqueProducts([...varied, ...photoReady, ...available]).slice(
    0,
    8,
  );
  // Prefer new discoveries, but keep useful collections visible in a small catalogue.
  const offerShelf = offers.filter(
    (product) => !shelf.some((item) => item._id === product._id),
  );
  const skin = collectionResults[0] ?? [];
  const dailyProducts = collectionResults[2] ?? [];
  const daily = prioritizeShelf(dailyProducts, shelf);
  const budgetProducts = collectionResults[3] ?? [];
  const budget = prioritizeShelf(budgetProducts, [...shelf, ...daily]);
  const budgetCategories = new Set<string>();
  const variedBudget = budget.filter((product) => {
    if (budgetCategories.has(product.category._id)) return false;
    budgetCategories.add(product.category._id);
    return true;
  });
  const budgetShelf = uniqueProducts([...variedBudget, ...budget]);
  const collectionTiles = homeCollections
    .slice(0, 3)
    .map((collection, index) => ({
      title: collection.title,
      detail: collection.description,
      href: collectionHref(collection),
      products: (collectionResults[index] ?? []).filter(
        (product) => productImage(product) !== "/product-placeholder.svg",
      ),
    }));
  const cloudName = getWebEnvironment().CLOUDINARY_CLOUD_NAME;
  // Category cards: the admin's image first, else an in-stock product photo from that category (the same source as the category page).
  const categoryPhotos = new Map(categoryArtwork);
  for (const product of photoReady) if (!categoryPhotos.has(product.category._id)) categoryPhotos.set(product.category._id, productImage(product));
  // Only approved artwork hosts reach next/image; anything else is ignored rather than breaking the page.
  const brandLogos = new Map((brandPages ?? []).flatMap(page => { const logo = campaignImageUrl(page.image, cloudName); return logo ? [[page.slug, logo] as const] : []; }));
  // Built-in sections by key. A published homepage layout (Website & growth → Homepage) orders, hides or interleaves them with
  // custom sections; without one, the built-in order below is today's homepage.
  const blocks: Record<HomeBuiltinKey, ReactNode> = {
    promo: <PromoBlock />,
    hero: <HeroBlock />,
    categories: <HomeCategories categories={[...categories].sort((a, b) => categoryRank(a.name) - categoryRank(b.name))} photos={categoryPhotos} />,
    'strip-top': <SectionStrips pages={campaigns} slot="home-top" cloudName={cloudName} />,
    essentials: <>
      <HomeShelf title={u(locale,"Your everyday essentials")} description={u(locale,"Small essentials. A little more care, every day.")} products={shelf} href="/collections/daily-care" />
      {!all.length ? (
        <section className="rounded-2xl bg-surface p-6">
          <h2 className="text-xl">{u(locale,"The catalogue is taking a moment.")}</h2>
          <p className="text-sm">{u(locale,"You can try again or contact the pharmacy for product enquiries.")}</p>
          <Link className="button text-sm" href="/">{u(locale,"Try again")}</Link>
        </section>
      ) : null}
    </>,
    'strip-middle': <SectionStrips pages={campaigns} slot="home-middle" cloudName={cloudName} />,
    collections: <HomeCollectionTiles collections={collectionTiles} />,
    offers: offerShelf.length >= 2 ? <HomeShelf title={u(locale,"A little more value")} description={u(locale,"Current offers, with the savings shown upfront.")} products={offerShelf} href="/offers" /> : null,
    daily: <HomeCompactShelf title={u(locale,"Personal care for every day")} description={u(locale,"Discover body, hair and personal care essentials.")} products={daily} href="/collections/daily-care" />,
    routine: <HomeRoutine products={skin} />,
    budget: <HomeCompactShelf title={u(locale,"AED 50 & under")} description={u(locale,"Available essentials within your budget.")} products={budgetShelf} href="/collections/under-50" />,
    'strip-bottom': <SectionStrips pages={campaigns} slot="home-bottom" cloudName={cloudName} />,
    brands: <HomeBrandStrip brands={catalogueBrands(available)} products={photoReady} logos={brandLogos} />,
    campaigns: <HomeManagedCampaigns campaigns={campaigns} />,
    recent: <RecentlyViewed locale={locale} cloudName={cloudName} />,
    help: <HomeSupport />,
  };
  return <>{preview && layout && 'unpublishedChanges' in layout && (layout.unpublishedChanges || !layout.published) ? <p role="status" className="notice m-0 p-3 text-sm">Previewing the saved draft homepage. Customers still see the published version.</p> : null}{sections.map(section => <Fragment key={section.id}>{section.type === 'builtin' ? blocks[section.key] : <CustomHomeSection section={section} locale={locale} cloudName={cloudName} categories={categories} logos={brandLogos} products={shelves.get(section.id)} />}</Fragment>)}</>;
}
