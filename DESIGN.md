# Al Mina Pharmacy storefront design

How the customer storefront looks and behaves. Admin has its own system in `docs/design/admin/`; nothing here applies to it.

**The feel:** a UAE delivery app that happens to be a pharmacy. White, calm and quick. Product photos bring the colour; the interface stays
flat and gets out of the way. Order comes from space, size and weight, so a screen should still make sense with every line removed.

| Document | Owns |
|---|---|
| [tokens.md](docs/design/tokens.md) | Colour, type, radius, space, elevation, motion, layers |
| [components.md](docs/design/components.md) | Anatomy and states of each component |
| [page-patterns.md](docs/design/page-patterns.md) | What is on each screen, in order |
| [responsive.md](docs/design/responsive.md) | Widths, fixed bars, safe areas, Arabic, what to check |

Code: tokens in `apps/web/src/app/(storefront)/storefront-tokens.css`, components in `storefront-system.css`. When a document and the
shipped screen disagree, fix the document in the same change.

## What we take from each app

Studied 29 December 2026 in the [Vibecode design library](https://www.vibecodeapp.com/design-library/apps) (about 100 screen sets). We take the
idea, never the brand's name, logo, artwork or claims, and never ship a library image.

| App | What we use |
|---|---|
| Talabat, Snoonu | White pages, sections divided by space and a bold heading, category photos on pale tiles, lime deal sticker |
| Swiggy, Zomato, Blinkit | 12px buttons that match the fields, borderless white cards on grey for cart and checkout, compact steppers, savings band, scalloped offer mark |
| Uber Eats | Borderless product card with a small "+", quiet help and detail rows |
| Instacart, Deliveroo | A thin bar showing what is left to reach the minimum order or free delivery |
| Talabat, Keeta | Outlined fields that turn ink on focus, map and one button in the location sheet |

## Lines

Space separates; lines do not. A line is allowed only as:

1. the outline of a field, an unselected choice or a secondary button;
2. the dashed rule above a bill's total, or around a coupon code.

Nothing else gets one: not sections, list rows, cards, headers, sheets, tabs or bars. If two things run together, add space or put one on
`well`. A bar that floats over scrolling content uses a shadow.

## Shape

- **Buttons, fields, selects, search and pay bars share one radius, 12px**, and one height, 48px.
- Chips, steppers, small buttons and thumbnails 8px. Cards and product wells 16px. Sheet tops 24px. Stickers 4px.
- Full circles are for avatars, radio marks, count badges and the WhatsApp button. Nothing else is a pill.

## Icons and pictures

- **Phosphor** is the icon library (`storefront-icons.tsx`): regular weight in ink, filled for the current tab. One colour, no box or tint behind
  it, 20px beside text and 24px alone.
- **Photos** carry categories, products and brands. A category without a photo of its own uses one of its products; with neither, it shows a plain
  tile with an icon, never a drawing.
- **Drawn artwork** (`<Art name="…">`) is for a few places only: the savings seal, offers and coupons, the cash and card choice, and empty or
  finished states. Delivery, location, help, account and information rows use icons.
- No card-network or wallet logos unless that method is live at checkout. No red cross on white (a protected emblem).

## Colour

- **Flat fills.** No gradient behind a tile, card, row or button. The one exception is the savings band.
- **Coral `#DA3729`** is the action: the main button, the chosen option, stepper signs. Coral words are for Change, Edit and the current tab.
  Other links are ink.
- **Green is money saved or a step completed. Lime is a deal sticker. Blue is a regular price.**
- One coral button per region. If everything is coral, nothing is.

## Layout

- **8-point grid.** Gaps, padding and control heights are multiples of 8. 4 is for text pairs and 12 for padding inside a small control; no
  other values.
- Browsing, product pages and sheets are plain white. Cart, checkout and account sit on `bg` with borderless white cards, inset from the
  screen edge.
- 32px between sections on phones, 48px on desktop; 16px from a heading to its content. More space above a heading than below it.
- Three levels per screen: a page or section title (800), the thing itself (600–700), support text (`muted`). Do not add a fourth.
- One fixed bar at the bottom at a time.
- Manrope 500 to 800; Noto Sans Arabic. Inputs are 16px.

## Words

- Say it once. No fine print that repeats the label above it, no "how this works" folds beside a simple choice.
- A row needs a second line only when that line changes what the shopper does.

## Movement

- Every press answers: scale .97 in 160ms, `ease-out`. Counts slide, "+" turns into the count, progress bars fill, sheets rise.
- Under 300ms, except sheets. Leaving is faster than arriving. Only transform and opacity move. Nothing starts from scale 0.
- Hover changes a fill, never underlines a row, and only where there is a real pointer.
- A coupon or an order gets a celebration; frequent actions do not. Reduced motion keeps every state and drops the movement.

## Rules that do not bend

- Text contrast 4.5:1, controls and focus 3:1, touch targets 44px. A control may look smaller than 44px if the area around it still presses. The
  carousel dots are the one exception, at 24px, because swiping does the same job.
- Real data only: no invented fees, delivery times, ratings, response times, memberships or thresholds.
- Design never changes a price, stock, quote, coupon, payment or order decision. The server owns them.
- English and Arabic ship together, with logical properties and isolated Latin and number runs.
- Production CSP blocks inline styles: no `style=` in markup or artwork.
- Edit the rule that is in force. Do not add another override below it.
