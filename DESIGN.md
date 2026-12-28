# Al Mina Pharmacy storefront design

How the customer storefront looks and behaves. Admin has its own system in `docs/design/admin/`; nothing here applies to it.

**The feel:** a UAE delivery app that happens to be a pharmacy. White, quick and easy to scan, with colour and drawn objects wherever
something means something to the shopper: paying, saving, delivery, help, an order going through. Screens that are only grey boxes, thin
outline icons and text are the failure we are avoiding.

| Document | Owns |
|---|---|
| [tokens.md](docs/design/tokens.md) | Colour, type, radius, space, elevation, motion, layers |
| [components.md](docs/design/components.md) | Anatomy and states of each component |
| [page-patterns.md](docs/design/page-patterns.md) | What is on each screen, in order |
| [responsive.md](docs/design/responsive.md) | Widths, fixed bars, safe areas, Arabic, what to check |

Code: tokens in `apps/web/src/app/(storefront)/storefront-tokens.css`, components in `storefront-system.css`, artwork in
`apps/web/public/design/art/` through `components/storefront-art.tsx`. When a document and the shipped screen disagree, fix the document
in the same change.

## What we take from each app

Reference screens: `docs/design/references/checkout flow/`. We take the idea, never the brand's name, logo, artwork or claims.

| App | What we use |
|---|---|
| Talabat | Overall theme: pill actions, tiles with a round "+", lime deal stickers, coloured category tiles, plain "Deliver to" text |
| Zomato | Savings band, scalloped bill, "Pay using" with a real picture of the method, bottom sheets, order-placed moment |
| Tata 1mg | Sections on grey, ticket coupons with a dashed code, pay bar, sign-in |
| Swiggy, Flipkart | Address rows, account shortcuts, order cards |
| Life Pharmacy, Noon | Delivery band with a filling bar, image cards on colour |
| Blinkit | Dense product grid |

## Icons and artwork

Three kinds, and each has one job:

1. **Controls** are Phosphor regular glyphs (`storefront-icons.tsx`): chevrons, close, search, plus, minus, heart, share.
2. **The current tab** is the same glyph, filled.
3. **Meaning** is drawn artwork (`<Art name="…">`): cash, card, coupon, savings, pin, rider, returns, store, order, help and so on.

- Never put an outline icon in a tinted square or circle. That combination is what makes a page look generated. Use a drawing with no box.
- Sizes: 36 beside one line of text, 44 in a two-line row, 56 for a choice the shopper must make, 88 and up when it is the picture on a card.
- A drawing is decoration: empty `alt`, and the words beside it say everything. Apart from rows of one list, do not show the same drawing twice in a view.
- New drawings: 48×48 viewBox, light from the top left, three or four tones per material, one highlight, a soft contact shadow, no outlines,
  no text, under 3 KB. Colours come from the set: coral, teal, green, gold, blue, violet, ink.
- No card-network or wallet logos unless that method is live at checkout. No red cross on white (a protected emblem); use the Al Mina
  flower or a white cross on teal.
- In Arabic, mirror only drawings that face a way (`qc-art-directional`: the rider). Money, cards and maps are never mirrored.

## Colour and depth

- **Coral `#DA3729`** is the action: buttons, the chosen option, the current step. Coral words are for Change, Edit and the current tab. Other
  links are ink.
- **Green is money saved or a step completed. Lime is a deal sticker. Yellow is delivery progress. Blue is a regular price.**
- **Tiles and cards carry colour.** Category tiles take five soft tints in turn; collection cards, coupons, savings, delivery progress and help
  each have their own gradient (values in tokens.md). Product photos stay on the pale well so packs read true.
- **One strong gradient per screenful.** It should be the thing worth noticing. Text on a gradient passes contrast at both ends.
- **Shapes with a reason:** a coupon has ticket notches, a bill has a scalloped edge, a deal sticker sits in the card's corner. Do not add
  shapes that stand for nothing.
- Depth is a soft shadow under what floats or is chosen, not a border on everything.

## Layout

- Browsing is on white. Product, cart, checkout and account sit on grey `#F2F3F7` in white sections: edge to edge with 8px bands on phones,
  rounded cards on desktop.
- Everything you press is a pill, except tiles and choice cards. Fields 12px, cards 16px, large cards and sheets 24px.
- One main action per region, and one fixed bar at the bottom at a time.
- Manrope 500 to 800; Noto Sans Arabic. Headings and prices 800. Inputs are 16px.

## Movement

Taps answer in 100ms. Choosing something moves it slightly; adding pops the badge; a coupon or an order gets a real celebration. Only
transform and opacity animate. Reduced motion keeps every state and removes the movement.

## Rules that do not bend

- Text contrast 4.5:1, controls and focus 3:1, touch targets 44px.
- Real data only: no invented fees, delivery times, ratings, memberships, cashback or free-delivery thresholds.
- Design never changes a price, stock, quote, coupon, payment or order decision. The server owns them.
- English and Arabic ship together, with logical properties and isolated Latin and number runs.
- Production CSP blocks inline styles: no `style=` in markup or artwork. No new icon library.
- Edit the rule that is in force. Do not add another override below it.
