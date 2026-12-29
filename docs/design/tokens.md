# Tokens

Every value lives in `apps/web/src/app/(storefront)/styles/tokens.css` under the `--am-` prefix. There is one name per value and no aliases. A colour,
size or shadow that is not here does not belong in the storefront.

## Colour

| Token | Value | Use |
|---|---|---|
| `canvas` | `#F2F3F7` | Page behind the cards of cart, checkout and account |
| `card` | `#FFFFFF` | Pages, cards, sheets, bars |
| `well` | `#F5F6F8` | Behind product photos, search, quiet buttons |
| `line` | `#E8E9ED` | Card outline, unfilled progress |
| `outline` | `#D4D5D9` | Secondary buttons, unselected choices |
| `field` | `#8B8D97` | Field and checkbox outline (3:1 on white) |
| `ink` | `#1C1C1E` | Headings, names, prices, icons |
| `body` | `#3D4152` | Paragraphs |
| `muted` | `#686B78` | Supporting text (4.8:1 or better) |
| `action`, `-hover`, `-press` | `#DA3729`, `#C42F22`, `#A8261B` | The main button; white text on it is 4.6:1 |
| `action-ink` | `#C42F22` | Coral words and signs |
| `action-soft` | `#FFF1EE` | Chosen option |
| `teal`, `teal-soft` | `#0B6E6E`, `#E4F4F3` | Category banner, delivery and care vectors |
| `save`, `save-strong`, `save-soft`, `save-ink` | `#1B7A3E`, `#0E8045`, `#E3F9EC`, `#0F5A33` | Money saved, step completed |
| `deal` | `#CFFF00` | "Save" tag, with ink words |
| `price`, `price-soft` | `#1F4E96`, `#EBF2FC` | Regular price; a product's own category tag |
| `extra`, `extra-soft` | `#5D4B8C`, `#F3F0FB` | A product's other category tags |
| `offer`, `offer-soft` | `#8A5200`, `#FFF6DA` | Offers and vouchers |
| `warn`, `warn-soft` | `#7A4A00`, `#FFF4D6` | A notice that needs attention |
| `band-mint`, `band-lime`, `band-gold` | `#C9F3D8`, `#E4F7D9`, `#FFF0BD` | The savings band in the cart, nowhere else |
| `error`, `error-soft` | `#B3261E`, `#FDECEA` | Something is wrong |
| `tint-coral`, `-green`, `-blue`, `-yellow`, `-purple` | pale fills | Home tiles, and section backgrounds staff choose |
| `fill-teal`, `-coral`, `-yellow`, `-green`, `-blue`, `-purple` | mid tones | The one filled area of a `ServiceIcon`; never text or a background |

## Type

Manrope, with Noto Sans Arabic. Sizes are `text-11` to `text-32`. `text-36` and `text-56` are for large screens' campaign banners only.

| Role | Phone | Desktop | Weight |
|---|---|---|---|
| Page title | 28 | 32 | 800 |
| Product name on its page | 22 | 28 | 800 |
| Category banner title | 20 | 28 | 800 |
| Section heading | 18 | 24 | 800 |
| Heading inside a page column (product details, contact, policies) | 18 | 18–20 | 800 |
| Heading on a category card | 15 | 18 | 700 |
| Price on the product page | 24 | 28 | 800 |
| Card name | 14 | 14 | 600 |
| Card price | 15 | 16 | 800 |
| Body | 15 | 15 | 500 |
| Support | 13 | 13 | 500 |
| Category tile label | 11–12 | 13–14 | 600–700 |
| Tag on a card | 11 | 11 | 500; the savings sticker is 800 |

Fields are always 16px, so phones do not zoom in. Nothing is smaller than 11px.

## Shape, space and depth

Gaps and padding are 4, 8, 12, 16, 24, 32, 40 or 48, written as plain values. Only the spaces that change with the screen have a token.

| Token | Value | Use |
|---|---|---|
| `round-tag` | 6 | Tags |
| `round-small` | 8 | Thumbnails, quantity control |
| `round-pill` | 999 | Chips, filters, tabs, pack choices |
| `round` | 12 | Buttons, fields, search, bars, photo wells in cards |
| `round-card` | 16 | Cards, banners |
| `round-sheet` | 24 | Top of a sheet |
| `round-full` | 999 | Circles, counts, progress |
| `gutter` | 16, 24, 32 | Page edge at phone, tablet, desktop |
| `gap-section` | 32, 48 | Between page sections |
| `page-top` | 16, 24 | From the header to the first content |
| `lift-1` | faint | Circles on a photo |
| `lift-2` | soft | Popovers, raised buttons |
| `lift-3` | clear | Dialogs, sheets |
| `lift-bar` | upward | Fixed bottom bars |

Cards are flat. Only something that floats has a shadow.

## Movement and layers

`time-press` 160ms, `time-quick` 160ms, `time-base` 220ms, `time-sheet` 300ms, `time-leave` 200ms. `ease-out` for arriving, `ease-in-out` for moving in place,
`ease-sheet` for sheets.

Layers, low to high: `layer-sticky`, `layer-popover`, `layer-modal`, `layer-toast`, `layer-skip`.
