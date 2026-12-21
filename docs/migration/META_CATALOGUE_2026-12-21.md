# Meta (Facebook and Instagram) catalogue — 21 December 2026

Part 1 of 3. Part 2 is the Meta Pixel (browser), part 3 the Conversions API (server). Each has its own switch, off by default.

## What changed in part 1

- `/feeds/meta.csv` (the existing Meta feed) now has **its own switch**, `META_FEED_ENABLED` (web, Vercel). It was tied to
  `CATALOG_FEEDS_ENABLED`, which also opens `google.xml`. Google stays as it was: `google.xml` still needs `CATALOG_FEEDS_ENABLED`.
  Both still need `APP_ENV=production` and `CHECKOUT_ENABLED=true`, an open store and a valid VAT policy.
- **No per-product Meta approval.** Owner decision (21 Dec 2026): every general-sale product with a public HTTPS photo goes to Meta,
  like Google. Medicines (`productType` not `general`) are never exported. The "Approved for Meta catalog export" switch was removed from
  the product editor; the stored `metaApproved` field and its index are left in place (nothing reads them for Meta now), so this
  can be reverted without a data change.
- The API export (`catalogExportPage`) no longer filters Meta on `metaApproved`.

## Reaching the feed

The production firewall's `bot blocker` rule already skips `/feeds/*` and the Meta crawlers (`facebookcatalog`, `meta-externalfetcher`,
`facebookexternalhit`), so Meta can fetch `https://alminapharmacy.com/feeds/meta.csv` without a challenge. Re-check this if the rule changes.

## Switching on (owner)

1. Merge and deploy this change (the switch is off, nothing changes).
2. Set `META_FEED_ENABLED=true` on Vercel and redeploy. `meta.csv` then answers 200 (CSV, no-store, noindex). Check the row count.
3. In Meta Commerce Manager add a catalogue data source: scheduled feed from that address, daily, currency AED.

## Rollback

Remove `META_FEED_ENABLED` (or set it to `false`) and redeploy: `meta.csv` answers 404 again. No data changed.

## Tests

`tests/catalog-preparation.test.ts` (switch independence, no approval needed, medicines excluded) and
`tests/catalog-import-integration.test.ts` (real MongoDB: Meta export lists a published product with `metaApproved: false`).
