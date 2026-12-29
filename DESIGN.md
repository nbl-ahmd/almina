# Al Mina Pharmacy storefront design

How the customer shop looks and behaves. The staff console has its own system in `docs/design/admin/`; nothing here applies to it.

**In one line:** a neighbourhood pharmacy that shops like a good delivery app. White pages, clean product photos in outlined cards, one coral
button, and small coloured vectors where they explain something.

| Document | Owns |
|---|---|
| [tokens.md](docs/design/tokens.md) | Colour, type, shape, space, depth, movement |
| [components.md](docs/design/components.md) | How each part is built and how it changes when used |
| [page-patterns.md](docs/design/page-patterns.md) | What each screen shows, in order |
| [responsive.md](docs/design/responsive.md) | Widths, fixed bars, Arabic, what to check |

Code lives in `apps/web/src/app/(storefront)/styles/`: `tokens.css` holds every value and each other file owns one part of the shop. A component
is styled in one file only. To change it, edit its rule; never add a second one further down.

## Where the look comes from

Two sources, in this order:

1. **The live shop.** The product card and the category browser (main category, section, subcategory) are what customers already know. Keep them.
2. **Delivery and pharmacy apps.** We use the idea, never a brand's name, logo, artwork or claims.

| From | What we use |
|---|---|
| Talabat, Instacart | Product page: large photo, name, price, then a fixed bar with the price and one button |
| Blinkit, Snoonu | Category rail with photos, coloured category tiles, "similar products" high on the page |
| myAster, Tata 1mg | A short row of drawn icons for delivery, payment and returns; a highlights table |
| Zomato, Swiggy | Offer seal and ticket, savings band, compact quantity control |
| Wolt | Empty states with one friendly drawing, one sentence and one button |

## Five decisions

**1. A card has an outline.** Something you can open or buy sits in a white card with a 1px `line` outline: products, category sections, highlights,
help. Space separates one section of a page from the next; there are no rules, boxes or grey bands between sections.

**2. Shape follows the job.** Buttons, fields, search and bars: 12px. Cards: 16px. Chips, filters, tabs and pack choices: pills. Icon buttons
on a photo (heart, add, count, share) and subcategory photos: circles. Tags: 6px. No other shapes.

**3. Colour has one meaning each.** Coral acts. Green means money saved or a step done. Lime marks a deal. Blue is a regular price and a product's own
category. Teal is Al Mina's voice: category banners, delivery and care. Tints fill shapes; words stay ink.

**4. Vectors explain, icons operate.**
- *Vectors* (`ServiceIcon`, Phosphor duotone on a tint; `Art` for larger drawings) appear only where a picture helps the shopper decide or feel
  finished: delivery, payment, returns and branch rows; offers, coupons and savings; account rows; help; empty states; a finished order.
- *Icons* (Phosphor regular, ink, 20 or 24px) run the interface: search, menu, close, arrows, tabs, edit, remove.
- Categories, products and brands use photos. A category with no photo at all uses a vector.
- No card-network or wallet logo unless that method is live. No red cross on white: it is a protected emblem.

**5. Say it once.** One title, one reason, one action. A row gets a second line only if it changes what the shopper does. Long text is cut to a few lines with
"Read more"; it stays in the page for search engines.

## Order on a screen

- 8-point grid. 4 and 12 are allowed only inside a component.
- Content starts 16px below the header on a phone and 24px on a desktop, on every page, including empty and signed-out ones.
- Sections are 32px apart on a phone, 48px on a desktop. A heading is 12px from its content.
- Browsing pages are white. Cart, checkout and account sit on `canvas` with white cards.
- One coral button in view per task. One fixed bar at the bottom at a time, and nothing floats over an open menu or sheet.
- On a phone, products or the main action show on the first screen.

## Movement

- Every press answers: scale .97 in 160ms, ease-out. Under 300ms for everything except sheets. Leaving is quicker than arriving.
- Only transform and opacity move, and nothing starts from zero size. Hover effects need a real pointer.
- "+" becomes the count, prices and counts slide, progress fills, sheets rise. While an item is being added the icon becomes three soft dots, never a
  spinning arrow; once added, a small copy of the photo arcs into the cart (about half a second) and the cart bumps. Disclosures open to their height. A placed order and an accepted coupon get a short celebration; nothing
  used many times a visit does.
- With reduced motion every state still shows, without the movement.

## Fixed limits

- Text contrast 4.5:1; controls and focus 3:1; touch areas 44px (carousel dots 24px, because swiping does the same job).
- Real data only: never invent fees, times, ratings, stock, memberships or "popular" claims.
- Design never changes a price, stock level, quote, coupon, payment or order. The server owns them.
- English and Arabic ship together, using logical properties and isolated numbers.
- Production blocks inline styles: no `style=` in markup or artwork.
