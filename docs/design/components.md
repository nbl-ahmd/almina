# Components — Al Mina Quick

Tokens: [tokens.md](tokens.md). Implementation: `storefront-system.css`. Each component lists anatomy, states and its reference.

## Actions

| Component | Anatomy | States | Reference |
|---|---|---|---|
| Primary button | Pill, 48px (52px in pay bars and sheets), `action` fill, white 700 label, optional 18px icon | hover `action-hover`; pressed `action-pressed` + scale .97; busy keeps width with a spinner; disabled `well` fill, `muted` label | Talabat "Checkout", 1mg "Confirm and pay" |
| Secondary button | Pill, white, 1.5px `line-strong`, ink label | hover `well`; pressed scale .97 | Talabat "Add items" |
| Text action | Coral `action-text` 800 label, no border — only for actions that change something (Change, Edit) | hover `action-tint` pill | 1mg "Change" |
| Link | Ink; underlined in running text. "View all ›" and policy links are ink, never coral | hover underline | Talabat |
| Icon button | 44px circle | pressed scale .92 | Zomato back, close |
| Floating close | 44px dark circle (`ink`) centred 60px above a phone sheet; inside the top-end corner on wider screens | pressed scale .92 | Zomato sheets |

## Inputs

| Component | Anatomy | States |
|---|---|---|
| Field | Label above (14px 700), 52px box, 12px radius, `line-strong` border, 16px text | hover `control`; focus ink border + ink outline; invalid `danger` border + message directly under the field (no summary box); the first invalid field takes focus |
| Search | 48px pill in `well`, magnifier at the start, coral round submit on the end | focus: white fill, ink border, `e-2` |
| Chip | 40px pill, white, `line-strong` border, 13px 700 | selected: `action-tint` fill, `action` border, `action-text` label; pressed scale .96 |
| Checkbox / radio | 20px, `action` accent | — |

## Commerce

| Component | Anatomy | Reference |
|---|---|---|
| Product tile | White, 1px `line`, 16px radius, 8px padding. Square `well` with contain-fit pack. Lime `deal` "Save AED n" sticker top-start (real saving only); save heart top-end; round white "+" (40px, `e-2`) on the photo's bottom-end corner. Below: name (14/600, wraps), pack or brand (12 `muted`), price (15/800) with former price struck through | Talabat "You might also like" |
| Tile stepper | Replaces "+" once in the cart: white pill, coral − and +, ink count; grows in from the corner (scale .85 + opacity → 1, 220ms); count slides on change | Talabat |
| Unavailable tile | Pack greyed, "Currently unavailable" badge; the round control stays visible but muted (`well` fill, bag icon) and disabled, named "Out of stock: {name}" | — |
| Shelf | Home sections hold one row of product tiles: on phones a swipeable rail (tiles ~42% wide, snap, bleeding to the screen edge); from 900px a paged row, five (900–1199px), six (1200–1439px) or seven (≥1440px) across, with round previous and next buttons that hide at either end | Talabat "You might also like" |
| Brand tile | 84px white square with a 1px `line` border, the pack photo inside, the brand name (12/700) below, in one swipeable row; a grid on desktop | Talabat "Big brands near you" |
| Category tile | Rounded 16px `well` square, pack inside, 12px 700 label below; 4 per row on phones | Med7 on Talabat "Shop by categories" |
| Cart line | 64px thumb · name, price + struck former price + lime "Save n%" · unit price; stepper pill at the end with Remove under it | Talabat cart |
| Header address | Plain text, no box or pin: "Deliver to" (12px `muted`) over the place (15px 800) and a chevron; the place truncates before it reaches the logo | Talabat "Deliver to Apartment" |
| Delivering-to row | Small grey pin (20px, no tile), "Delivering to **Home**", address below in `muted` (2 lines), "Change" | 1mg checkout |
| Choice rows | Full-width rows divided by `line`: icon, title, one-line hint, chevron ("Use my current location", "Choose on map") | Zomato "Add Address" |
| Cookie banner | At most 150px on a 412px phone: title and "Customize" on one line, one short sentence with the privacy link, then Accept all and Reject optional in the same size, weight and row. All detail is under Customize, where the buttons stay in view while the text scrolls | Own pattern |
| Info rows | Product page delivery and returns: icon, title, hint, chevron to the policy | 1mg product page |
| Bill | Rows: item total, discounts in `save`, fees as returned (dotted underline explains), dashed rule, "To pay" 17/800 | Zomato "Bill summary" |
| Savings strip | `save-tint` pill-cornered strip, green check, "You save AED n on this order" | 1mg |
| Pay button | Fixed on phones: one 56px coral pill holding the total (amount over a small "Total"/"Item total" label) on the start side and the action with a chevron on the end. The action name stays the accessible name | Zomato "₹297 TOTAL · Place Order ▸" |
| Coupon box | One 52px field, "Enter coupon code" placeholder, coral "Apply" text inside the end of the box (disabled while empty). Applied: dashed green row on mint with a tag icon, the code and "Coupon applied", and a quiet "Remove coupon" | 1mg "Enter Coupon Code … Apply" |
| Checkout progress | Three labelled steps on one line (Delivery · Payment · Confirmed), 22px number discs, coral current, green done, hairline connectors | Baymard: show every real step |
| Order placed | 72px green disc whose tick draws once, title and thanks, then white cards on grey: tracker, number and total, items and delivery, next steps; coral "Continue shopping", ink "Contact pharmacy" link | Zomato / Talabat order placed |
| Basket bar | Phones, browsing pages only: coral pill above the tabs with cart icon, count badge, "n items" and "View cart ›"; slides up once, badge pops on change. Count only, never prices | Talabat "View basket" |

## Navigation

| Component | Anatomy |
|---|---|
| Header (phone) | Logo · address pill · menu; search pill on its own row |
| Header (desktop) | Ink utility bar · logo, search, address pill, account, coral cart pill with badge · department row |
| Bottom tabs | 5 destinations, 22px icons, 11px labels; current = coral label + filled icon; badge pops on change |
| Section heading | 20/24px 800 title, optional 13px `muted` description, coral "View all ›" |

## Overlays

| Component | Anatomy |
|---|---|
| Bottom sheet | Phones: full width, 24px top corners, grabber, floating dark close, internal scroll, safe-area padding. ≥600px: centred 480px dialog with close inside |
| Filter sheet, menu | Radix; slide from bottom / start edge, scrim fades |
| Popover (search, mega menu) | 16px radius, `e-3`, grows from its trigger (scale .97) |

## Interaction states every component ships

Default, hover (fine pointers only), pressed, focus-visible (2px `info` outline with white gap), selected, disabled, busy, error, and
long-content (Arabic and long names wrap; nothing truncates on detail, cart or checkout).

## Success moments and micro-interactions

Shared helpers: `apps/web/src/lib/ui/celebration.ts` (`playChime`, `haptic`, `burst`, `bump`, `primeAudio`, `prefersReducedMotion`).
Celebration is for rare moments; frequent actions get a nudge.

| Moment | What happens | Frequency rule |
|---|---|---|
| Order placed (cash on delivery) | Full-screen green overlay: the white disc grows with a ring pulse, the tick draws, one confetti burst, "Order placed!" and the order number rise in, a three-note chime (G5 B5 E6, peak gain 0.12) and a short haptic; it fades at ~1.7s to the receipt. It takes no focus or pointer events; the receipt heading is already focused underneath | Once per order |
| Coupon accepted | Applied row pops in, a small confetti burst, a two-note chime and a 12ms haptic | Only when a code is newly accepted, not on reload |
| Add to cart | The "+" grows into the stepper; on phones the basket bar bumps (1.04) with an 8ms haptic; the badge pops | Every add: nudge only |
| Savings strip | Pops in, then one light sweep | Once on appear |
| Save product | The heart pops (1.3) and fills coral | Per toggle |
| Go to cart | The new state settles in | Per add on the product page |
| Checkout steps | The next step's content rises 8px; the pay button shimmers and its spinner turns while working; a chosen payment card settles | Per step |

Audio is synthesized with the Web Audio API (no files) and unlocked inside the "Place order" tap, as browser autoplay rules require.
Haptics use `navigator.vibrate` where supported (Android); iOS ignores it. Reduced motion: no confetti, no movement; the order
screen shows complete and leaves after ~1s; sound still plays because it carries no motion.


## Cart card (desktop) and drawers (3 December 2026)

- From 900px the basket is a card at the bottom right (320px): item count, the three newest lines with current unit price,
  **View cart**. No totals; the cart validates them. It slides in from the right, does not block the page, and folds into a
  56px tab. Open or folded is remembered for the visit; it starts open only from 1280px. It sits above the WhatsApp button
  and hides while a dialog is open. Phones keep the basket bar.
- From 900px, filters and the coupon list are drawers on the reading-end side, full height. Focused tasks (share, review,
  photo zoom, offers, delivery) stay centred.
- Floating pieces enter and leave: arrive 220–300ms on the drawer or ease-out curve, leave faster; only transform and opacity.

## Former prices and add confirmation (3 December 2026)

- Every former price is a `<del>`; the strike line is drawn on its amount (cards, product page, cart, checkout items, saved,
  recently viewed, the cart card). Order history and invoices are unchanged.
- The dirham mark is sized to the digits' cap height and sits on their baseline.
- A successful add shows no "Added to cart" line: the stepper or **Go to cart** is the confirmation, and the words stay for
  screen readers. Errors still show.
- Add-to-cart, cart quantity and saved-list errors pop up as toasts (top centre, closable, 5s); they no longer push the page.
  The cart's load failure (with **Try again**) and form field errors stay inline, because they need action where they are.
  The product page has no separate **Checkout** link under the button; **Go to cart** leads there.
