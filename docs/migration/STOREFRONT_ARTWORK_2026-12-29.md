# Storefront redesign, 29 December 2026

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

## Second pass, same day: calmer

The owner looked at the version above and found it overdone. The design language was rewritten from about 100 screen sets of delivery apps
(Talabat, Deliveroo, Keeta, Swiggy, Zomato, Blinkit, Uber Eats, Instacart, Snoonu; Noon and Smiles are not in that library).

- Space instead of lines, one 12px corner for buttons and fields, an 8-point grid, photos for categories.
- Drawings only for savings, coupons, cash and card, and empty or finished screens. 18 of the 27 files were removed; the rest of the interface
  uses the Phosphor icons already installed.
- Product cards lose the stepper: "+" adds one, then shows the count and opens the product page.
- New minimum-order bar in the cart. It uses the published minimum and the same check that already disabled checkout; checkout still decides.
- The carousel has no pause button. Hover, focus and touch hold it, and choosing a slide stops it.
- The delivery sheet no longer shows the storage note or the "location data" fold. OpenStreetMap credit remains on the map.
- Motion follows one set of durations and curves; the overshoot on hearts and ticks is gone.
- The category artwork read on the home page is strict for shared renders, so a page without photos is never stored.

## Third pass, same day: closer to the live shop

The owner liked the direction but wanted the live shop's product card and category structure back, small vectors, a better product page, and the old
rules gone.

- Product card and category browser follow measurements of the live shop: outlined cards, circle controls, side rail, section cards, circular subcategories.
- Stylesheets were replaced by `styles/tokens.css` and one file per part. `DESIGN.md` and its four documents were written again from nothing.
- Product page: edge-to-edge photo on phones, information rows with vectors, total in the fixed bar, "Read more", specification table, similar products
  before reviews. The total in the bar is display only; the cart and checkout still price the order.
- `ServiceIcon` (two-tone Phosphor) for delivery, returns, payment, branch, account and menu shortcuts.
- One spacing rule from header to content fixes the empty cart touching the header.
- Menu, category index, brands, search, no-results and guest checkout were tidied. The home skincare routine no longer shows one product for two steps.

## Rollback

Revert the storefront commits on this branch. Nothing is stored.
