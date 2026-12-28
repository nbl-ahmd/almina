# Storefront components

Tokens: [tokens.md](tokens.md). Artwork rules: [DESIGN.md](../../DESIGN.md#icons-and-artwork). Code: `storefront-system.css`.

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
| Checkbox / radio | 20px, white box, `action` fill with a white tick when on | — |
| Select | A field with our own chevron at the end | as Field |

## Commerce

| Component | Anatomy | Reference |
|---|---|---|
| Product tile | White, 1px `line`, 16px radius, 8px padding. Square `well` with contain-fit pack. Lime `deal` "Save AED n" sticker flush in the card's top-start corner, clear of the heart (real saving only). No photo: the Al Mina bag, faded; save heart top-end; round white "+" (40px, `e-2`) on the photo's bottom-end corner. Below: name (14/600, wraps), pack or brand (12 `muted`), price (15/800) with former price struck through | Talabat "You might also like" |
| Tile stepper | Replaces "+" once in the cart: white pill, coral − and +, ink count; grows in from the corner (scale .85 + opacity → 1, 220ms); count slides on change | Talabat |
| Unavailable tile | Pack greyed, "Currently unavailable" badge; the round control stays visible but muted (`well` fill, bag icon) and disabled, named "Out of stock: {name}" | — |
| Shelf | Home sections hold one row of product tiles: on phones a swipeable rail (tiles ~42% wide, snap, bleeding to the screen edge); from 900px a paged row, five (900–1199px), six (1200–1439px) or seven (≥1440px) across, with round previous and next buttons that hide at either end | Talabat "You might also like" |
| Brand tile | 84px white square with a 1px `line` border, the pack photo inside, the brand name (12/700) below, in one swipeable row; a grid on desktop | Talabat "Big brands near you" |
| Category tile | Rounded 16px square in one of five tints in turn, pack or drawn artwork inside, 12px 700 label below; 4 per row on phones | Med7 on Talabat "Shop by categories" |
| Cart line | 64px thumb · name, price + struck former price + lime "Save n%" · unit price; stepper pill at the end with Remove under it | Talabat cart |
| Header address | Plain text, no box or pin: "Deliver to" (12px `muted`) over the place (15px 800) and a chevron; the place truncates before it reaches the logo | Talabat "Deliver to Apartment" |
| Delivering-to row | Drawn pin (36px, never boxed), "Delivering to **Home**", address below in `muted` (2 lines), "Change" | 1mg checkout |
| Choice rows | Full-width rows divided by `line`: 44px drawing, title, one-line hint, chevron ("Use my current location", "Choose on map") | Zomato "Add Address" |
| Cookie banner | At most 150px on a 412px phone: title and "Customize" on one line, one short sentence with the privacy link, then Accept all and Reject optional in the same size, weight and row. All detail is under Customize, where the buttons stay in view while the text scrolls | Own pattern |
| Info rows | Product page delivery, returns and branch stock: 44px drawing, title, hint, chevron to the policy | 1mg product page |
| Payment choice | 84px card: 56px drawing of the cash or card, method (16/800), one-line hint, radio disc at the end. Chosen: coral border and tint, soft coral shadow, the drawing grows and tilts slightly | Zomato "Pay using" |
| Delivery instruction | Card with a 40px drawing over its label; a coral tick in the corner when on | Zomato |
| Free-delivery progress | Yellow band: rider, what is left to spend, filling green bar | Life, Talabat |
| Bill | `well` slip with a scalloped lower edge. Rows: item total, discounts in `save`, fees as returned (dotted underline explains), dashed rule, "To pay" 17/800 | Zomato "Bill summary" |
| Savings band | Mint-to-gold gradient, 44px savings seal, "You save AED n on this order" in `save-ink` 800 | Zomato |
| Pay button | Fixed on phones: one 56px coral pill holding the total (amount over a small "Total"/"Item total" label) on the start side and the action with a chevron on the end. The action name stays the accessible name | Zomato "₹297 TOTAL · Place Order ▸" |
| Coupon box | One 52px field, "Enter coupon code" placeholder, coral "Apply" text inside the end of the box (disabled while empty). Applied: dashed green row on mint with the drawn coupon, the code and "Coupon applied", and a quiet "Remove coupon" | 1mg "Enter Coupon Code … Apply" |
| Coupon ticket | "View available offers" and each listed code are tickets: warm paper, a punched notch at both ends, the drawn coupon; the code sits in a dashed box beside Apply | 1mg |
| Checkout progress | Three labelled steps on one line (Delivery · Payment · Confirmed), 22px number discs, coral current, green done, 3px connectors that turn green behind you | Baymard: show every real step |
| Order placed | 72px green disc whose tick draws once, title and thanks, then white cards on grey: tracker (three 44px drawings, later steps greyed), number and total, items and delivery, next steps; coral "Continue shopping", ink "Contact pharmacy" link | Zomato / Talabat order placed |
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

### On desktop, from 900px

- The basket is a 320px card at the bottom right: item count, the three newest lines, **View cart**, no totals. It folds into a 56px tab,
  remembers that for the visit, starts open only from 1280px, sits above the WhatsApp button and hides behind dialogs.
- Filters and coupons open as full-height drawers at the reading end. Focused tasks (share, review, zoom, delivery) stay centred.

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
| Savings band | Pops in, then one light sweep | Once on appear |
| Save product | The heart pops (1.3) and fills coral | Per toggle |
| Go to cart | The new state settles in | Per add on the product page |
| Checkout steps | The next step's content rises 8px; the pay button shimmers and its spinner turns while working; a chosen payment card settles | Per step |

Audio is synthesized with the Web Audio API (no files) and unlocked inside the "Place order" tap, as browser autoplay rules require.
Haptics use `navigator.vibrate` where supported (Android); iOS ignores it. Reduced motion: no confetti, no movement; the order
screen shows complete and leaves after ~1s; sound still plays because it carries no motion.

## Prices and feedback

- Every former price is a `<del>` with the strike on its amount. The dirham mark matches the digits' height and baseline.
- After adding, the stepper or **Go to cart** is the confirmation; the words stay for screen readers.
- Add, quantity and saved-list errors are toasts. A cart that failed to load and form errors stay inline, where they can be fixed.
