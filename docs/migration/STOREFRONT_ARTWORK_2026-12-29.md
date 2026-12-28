# Storefront artwork and colour, 29 December 2026

Not deployed. Display only: no price, stock, quote, coupon, payment, order, URL, API or database change.

## Why the shop looked pale

The design documents asked for it. They allowed one thin outline icon family, a small grey pin, colour "used sparingly", and had no
rule for illustration, tickets or gradients. Several layers of older systems (Market Green, Coral Edition, Quick Commerce Edition) were still
in the folder and disagreed with the shipped shop. So everything the shop drew itself came out grey.

## What changed

- 27 drawings in `apps/web/public/design/art/`, used through `components/storefront-art.tsx`. They are static files, so they add nothing
  to the JavaScript bundle, are cached like other public design assets, and work under the production CSP.
- Checkout: drawn cash and card choices, delivery-instruction cards, connected progress steps, a picture tracker after ordering.
- Cart: savings band, scalloped bill, ticket-shaped offers, free-delivery band, empty-cart scene.
- Home and categories: five tile tints, coloured collection cards, drawn fallbacks for categories without a photo.
- Product, account, orders, saved products, empty search, sign-in, delivery sheet, contact and about use the same set.
- Fixed on the way: the "Save" sticker no longer runs under the heart, the checkbox tick is white, selects have our own chevron,
  products without a photo show a faded Al Mina bag instead of "Image unavailable" under the "+" button.
- `DESIGN.md` and its documents were rewritten and shortened. Removed because superseded: `design-review.md`, `references.md`,
  `directions.png`, five early reference images and one old critique. All remain in Git at 487df3e3.

## Rollback

Revert the storefront commits on this branch. Nothing is stored.
