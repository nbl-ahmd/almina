# Storefront components

Tokens: [tokens.md](tokens.md). Icon, line and artwork rules: [DESIGN.md](../../DESIGN.md). Code: `storefront-system.css`.

## Actions

Every button has the same 12px corners as the fields, so a button beside a field lines up with it.

| Component | Anatomy | States |
|---|---|---|
| Primary button | 48px, `action` fill, white 700 label, optional 20px icon | hover `action-hover`; pressed `action-pressed` and scale .97; busy keeps its width and shows a spinner; disabled is faded |
| Secondary button | 48px, white, 1px `line-strong` outline, ink label | hover `well`; pressed scale .97 |
| Text action | Coral `action-text`, 700, no underline. Only for actions that change something (Change, Edit, Sign in) | hover `action-tint` fill |
| Link | Ink, 600. Underlined only inside a sentence. "View all ›" is ink | hover changes the fill or colour, never adds a line |
| Icon button | 44px press area, 12px corners, white over a photo, otherwise no fill | pressed scale .95 |
| Sheet close | 44px ink circle above a phone sheet; 12px square inside the corner on wider screens | pressed scale .95 |

## Inputs

| Component | Anatomy | States |
|---|---|---|
| Field | Label above (14px, 600), 48px box, 12px corners, 1px `control` outline, 16px text, 16px inside padding | hover darker outline; focus ink outline; invalid `danger` outline with the message directly under it. The first invalid field takes focus |
| Select | The same box with our chevron. Where the browser supports it, the list is a white 16px card with a tick on the chosen row; elsewhere the system list opens | as Field; the list grows from the box in 160ms |
| Search | 48px `well` box, magnifier at the start, coral 40px button inside the end | focus: white fill, ink outline |
| Chip | 40px, 8px corners, `well` fill, no outline, 14px 600 | chosen: `action-tint` fill, coral label; pressed scale .97 |
| Filter and sort | A chip with an icon, and a select drawn as a chip | as Chip and Select |
| Checkbox, radio | 24px, white with a `control` outline; coral with a white tick when on | – |
| Stepper | `well` box, 8px corners, coral − and +, ink count. 36px tall in the cart with a 44px press area; 48px on the product page beside "Add to cart" | count slides 160ms; − is faded at one, + at the stock limit |

## Commerce

| Component | Anatomy |
|---|---|
| Product card | No outline and no box. Square 16px `well` with the photo; lime saving sticker top start, heart top end, white "+" bottom end. Below: category tags, name (14/600, two lines), pack, price |
| "+" and count | One tap adds one. The "+" then becomes a coral square with the amount in the cart, which opens the product page. Amounts change on the product page or in the cart, never on the card |
| Category tile | Square 16px `well` with a photo: the category's own, else one of its products. With neither, a plain care icon. Label below, 12px 600. Four to a row on phones |
| Brand tile | The same square with a pack photo, or the brand's first letter |
| Cart line | 72px photo, name, trash icon at the end; price, struck former price and saving sticker; stepper at the end. "Per item" shows only from two up |
| Order progress | One sentence with a 24px icon and a 6px bar that fills. Coral while the basket is under the minimum order, green for free delivery. One at a time: the minimum first |
| Bill | `well` slip with a scalloped lower edge; dashed rule above the total |
| Savings band | Mint to gold, savings seal, "You save AED n on this order". The one gradient in the shop |
| Coupon box and ticket | Field with "Apply" inside its end. Offers and applied codes are tickets with a punched notch and a dashed code |
| Pay bar | One 56px coral button: total at the start, action and chevron at the end |
| Payment choice | Drawn cash or card, method, one-line hint, radio mark. Chosen: coral outline and tint |
| Delivery instruction | A chip with an icon (bell off, phone off, door) |
| Checkout progress | Three labelled steps with number discs; done is green with a tick |
| Basket bar | Phones, browsing pages: coral bar above the tabs with the item count and "View cart ›". Count only, never prices |

## Rows

A row is a 24px icon, a title (600), an optional second line (`muted`) and a chevron if it opens something. 48px or taller. No lines
between rows, no tint behind the icon.

- **Header address:** "Deliver to" over the place and a chevron, no box and no pin. The place shortens before it reaches the logo.
- **Delivering to:** pin, "Delivering to **Home**", address, "Change".
- **Choice:** "Use current location", "Choose on map". A saved address is the same row.
- **Product information:** delivery, returns, stock at the branch.

## Help ("Questions about a product?")

`PharmacyHelp` in `pharmacy-contact.tsx`, used on home, listings, product pages and the cart. A `well` card with a question, one sentence, and two
equal white buttons: WhatsApp and Call us. The buttons do the thing; they never lead to another page that offers the same two choices.

## Carousel

Swipe, or tap a dot. Dots sit under the picture: 6px, the current one ink, each with a 24px press area. No pause button: hovering, focusing or
touching holds the slides, and choosing one stops them for good. Reduced motion never auto-plays.

## Overlays

| Component | Anatomy |
|---|---|
| Bottom sheet | Phones: 24px top corners, grabber, scrolls inside, safe-area padding. From 600px: a centred 480px dialog |
| Filter sheet | Fields, then one fixed footer with Reset and Apply filters. Close or swipe back to cancel. A drawer on wide screens |
| Popover (search, menu) | White, 16px corners, `e-3`, grows from its trigger |
| Desktop basket card | From 900px, bottom end: item count, three newest lines, **View cart**. Folds to a 56px tab and remembers it for the visit |

## Movement

Durations and curves are in [tokens.md](tokens.md). Shared helpers: `apps/web/src/lib/ui/celebration.ts`.

| Moment | What happens |
|---|---|
| Any press | Scale .97 (.95 for small icon buttons), 160ms |
| Add to cart | "+" turns into the count (scale .9 and fade, 220ms); the count slides; the basket bar nudges with an 8ms haptic |
| Order progress | The bar fills in 400ms; at the goal the icon becomes a tick |
| Save product | The heart fills and grows a little (1.16), 280ms |
| Sheets | Rise in 300ms, leave in 200ms |
| Checkout steps | The next step rises 10px, 280ms |
| Coupon accepted | Applied ticket appears, small confetti, two notes, haptic. Only for a newly accepted code |
| Order placed | Green screen, tick draws, one confetti burst, three notes; the receipt follows at about 1.7s. Once per order |

Only the last two celebrate. Reduced motion: no confetti and no movement; every state still shows.

## Every component ships

Default, hover (real pointers only), pressed, keyboard focus (2px ring), chosen, disabled, busy, error, and long content. Arabic and long names
wrap; nothing is cut off on product, cart or checkout pages. Former prices are `<del>`. Add, quantity and saved-list errors are toasts; form errors
and a cart that failed to load stay inline.
