# Meta Pixel (part 2 of the Meta work), 21 Dec 2026

> Read first: `STOREFRONT_POLISH_2026-12-23.md`, phase 2. It changes which pages and products Meta may see, closes the referrer risk, and
> records that Meta itself blocks AddToCart, InitiateCheckout and Purchase for alminapharmacy.com.

Part 1 (catalogue feed) is in `META_CATALOGUE_2026-12-21.md`. This part records shopper behaviour so Meta can optimise ads and match
catalogue products. Part 3 (Conversions API, server-side purchases) is separate.

## Behaviour
- Off until `META_PIXEL_ID` is set. It loads only beside PostHog, only when the shopper has chosen **allowed**, and never with Do Not Track or
  Global Privacy Control. No anonymous or cookieless pings reach Meta (unlike Google advanced mode).
- Withdrawing permission, or a privacy signal, revokes consent and removes `_fbp`/`_fbc`.
- `autoConfig` is off and `disablePushState` is on: Meta never reads page content or buttons by itself. The shop sends only these, from the same
  `track()` events as GA4 (`apps/web/src/lib/analytics/meta.ts`): `PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase`.
- Products are sent by **catalogue id** (`catalog_id` = the feed `id`, the product code such as `PD0009`), quantity and price. Never the name.
  Medicines (`product_otc`) are never sent. Test payments are not sent.
- The pixel reads the page address itself, so `PageView` is withheld on `/products/*`, `/search`, `/account`, `/unsubscribe`, `/admin`, `/wholesale`
  (product pages count through `ViewContent`, general-sale only). Add-to-cart on search and account pages is withheld too.
- `Purchase` carries the order total and the random per-order id as `eventID` (for the later server-side copy to deduplicate).
- Residual risk: on a full page load the browser's referrer to Meta can be the previous same-site page. Only a shopper who allowed analytics is
  affected, and Meta's pixel receives no medicine name from the shop itself. Review before enabling for wider use.
- Page policy (`proxy.ts`) adds `connect.facebook.net` (script, connect) and `www.facebook.com` (connect, img) only when `META_PIXEL_ID` is set.
- Privacy page gains a Meta paragraph only when the pixel is configured.

## Switch on
1. Vercel production env: `META_PIXEL_ID=1211709261204777` (Al Mina Storefront dataset). Redeploy.
2. Accept analytics on the live site, browse, add to cart; check Events Manager -> Test events / Overview for `PageView`, `ViewContent`, `AddToCart`.
3. Verify the domain `alminapharmacy.com` in Meta Business Settings, and set the dataset's aggregated event priorities.

## Roll back
Remove `META_PIXEL_ID` and redeploy: no script, no policy entries, no privacy paragraph.

## Tests
`tests/meta-pixel.test.ts` (mapping, medicines, pages, purchase) and `tests/meta-client.test.ts` (consent routing, revoke, privacy signal).
