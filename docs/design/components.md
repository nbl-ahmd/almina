# Components

Values: [tokens.md](tokens.md). Principles: [DESIGN.md](../../DESIGN.md). The stylesheet named beside each group is the only one that styles it.

## Buttons and links: `controls.css`

| Part | Looks like | When used |
|---|---|---|
| Main button | 48px, coral, white 700 label, 12px corners | darker on hover, .97 when pressed; busy keeps its width; disabled fades |
| Quiet button | 48px, `well` on white or white on `well`, ink label | fill turns `line` on hover |
| Outlined button | 48px, white, 1px `outline`: Try again, Browse | the same |
| Circle button | white circle with `lift-1`, on a photo: heart 32px, add 40px, gallery 44px | .94 when pressed; a smaller circle keeps a 44px touch area |
| Text action | coral, 700, no underline: Change, Edit, Sign in | only for something that changes or opens a step |
| Link | ink, 600; underlined only inside a sentence | colour or fill changes, never a new line |

## Fields: `controls.css`

Label above, 48px box, 12px corners, 1px `field` outline, 16px text. Focus is an ink outline. An error outlines the box and puts its message directly
underneath, and the first wrong field takes focus. A select is the same box with our chevron. Search is a `well` box with a coral 40px button inside its end.
A chip is 40px, 8px corners, `well`; chosen is `action-soft` with coral words.

## Product card: `product-card.css`

The live shop's card. White, 1px `line` outline, 16px corners, 6px inside padding.

1. Square photo well, 12px corners. Lime "Save" tag with the offer seal at the top start, heart at the top end, add circle at the bottom end.
2. Category tags in one line: its own category blue, the others violet. They scroll out of sight rather than wrap.
3. Name, 14/600, up to three lines. Pack or brand, 13 `muted`.
4. Price at the foot of the card, so prices line up along a row: blue, or green with the old price struck through.

"+" adds one and becomes a coral circle with the number in the cart. That circle opens the product page, where the amount is changed. There is no
stepper on a card. A sold-out card is faded, says so on the photo and has no "+".

## Categories: `categories.css`

| Part | Looks like |
|---|---|
| Rail | Main categories down the side on `well`: 96px with 44px circles on a phone, 200px with names beside photos on a desktop. The current one is white with coral words and a coral edge |
| Banner | `teal-soft`, the main category's name and "View all products" |
| Section card | Outlined card: section name, "View all", then its subcategories |
| Subcategory | 72px circular photo with its name; three across on a phone, up to seven on a desktop |
| Subcategory strip | The same circles in one row above a listing; the chosen one has a coral ring |
| Index | Every section and subcategory as plain links under the browser |

A category uses its own photo, then one of its products, then the care vector.

## Vectors: `components/service-icon.tsx`, `base.css`

`ServiceIcon` is Phosphor duotone: ink lines and one flat fill (`fill-*`). On a `well` card it sits in a 40px white circle. Used for delivery, returns, shop,
cash, card, offers, orders, saved, addresses, help, rewards and a category without a photo. The seal inside a "Save" tag is solid ink.

`Art` holds the few larger drawings: empty bag, saved heart, empty search, savings seal, coupon, cash, card, finished order. A screen shows one, except
checkout's payment choice. Nothing else is drawn, and a vector never decorates a heading.

## Product page: `product-page.css`

| Part | Looks like |
|---|---|
| Gallery | Photo on `well`, edge to edge on a phone. Heart, share and zoom circles at the end side; "1 / 4" when there are several |
| Buying panel | Brand and category, name, rating if there is one, price with "Save n%" and stock, amount and "Add to cart", payment line |
| Information rows | One `well` card: delivery, branch stock, returns. Vector, title, one line, chevron |
| Fixed bar | Phones: amount and "Add to cart" with the total at its end, once the inline button has left the screen |
| About | First lines, then "Read more". Directions, ingredients and warnings are folds |
| Specifications | Two columns on alternating `well` rows |
| Reviews | Average, count and "My orders" in one `well` card, then the reviews |

## Cart and checkout: `cart.css`, `checkout.css`

| Part | Looks like |
|---|---|
| Cart line | 72px photo, name, bin; price, old price, "Save" tag; compact amount control at the end |
| Amount control | `well`, 8px corners, coral signs, ink number; 36px in the cart with a 44px touch area, 48px on the product page |
| Order progress | One sentence and a 6px bar. Coral below the minimum order, green towards free delivery; one at a time |
| Savings band | Mint to gold with the seal. The only gradient in the shop |
| Bill | `well` slip with a scalloped edge, dashed line above the total |
| Offer ticket | `offer-soft` with punched sides |
| Payment choice | Drawn cash or card, name, one line, tick. Chosen: coral outline and tint |
| Steps | Three numbered discs; done is green with a tick |
| Pay bar | One 56px coral button: total at the start, action at the end |

## Help: `PharmacyHelp`, `AssistCard`

One `well` card: a question, a sentence, and white WhatsApp and Call buttons that do exactly that. A screen has one of them, never both.

## Empty screens

A white card or page with space above, one drawing, a short bold title, one sentence, one coral button, and at most one text link.

## Menu, sheets and dialogs: `header.css`, `overlays.css`

- The phone menu opens with four vectors (offers, saved, orders, contact), then category rows, then collections as chips.
- A sheet rises from the bottom on a phone with 24px top corners and a handle; from 600px it is a centred dialog.
- Fixed bars and the WhatsApp button hide while a menu or sheet is open.
- Carousel dots are 6px with a 24px touch area. There is no pause button: pointing, touching or focusing holds the slides.
- Desktop shelf arrows are white circles halfway down the photo, clear of the heart and the "+".

## States every part needs

Default, hover (real pointer), pressed, keyboard focus, chosen, disabled, busy, error, very long text, Arabic. Old prices are `<del>`. Errors from adding or
saving are toasts; form errors stay beside the field.
