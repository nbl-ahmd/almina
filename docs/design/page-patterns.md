# Storefront pages

Components: [components.md](components.md). Sections are divided by 32px on phones and 48px on desktop, never by a line.

## Home
Header with "Deliver to" and search → carousel → category photos (one swipeable row on phones) → shelves of products with "View all ›" →
collection card → skincare routine → brands → help → footer. On phones a basket bar floats above the tabs once the cart has items. Home alone
has the floating WhatsApp button. Carousel frames are 2:1 below 900px and 16:5 from 900px, whatever the artwork's size.

## Listing, category, search
Title and short description → Filters and category chips in one scrolling row → result count and sort → product grid → page buttons only when
there is another page → help. Desktop has a filter column with no box around it. Empty results offer categories.

## Categories
`/categories` shows category photos. Once a main category exists it has a side rail (the current one has a `well` fill), a banner or name, and
subcategory photos by section. A subcategory with nothing on sale is not offered. The desktop menu shows the same three levels.

## Product
Plain white. Adverts land here, so on a 412×839 phone the price and **Add to cart** sit above the cookie banner in both languages, and nothing opens
by itself. Photo in a `well` (phones: `clamp(208px, 32svh, 340px)` high) with save and share at the top end, zoom at the bottom end, "1 / 4" at the
bottom start. Then category, name (h1), price row with stock at the end, stepper and "Add to cart", one payment line naming only methods checkout
offers, and information rows for delivery, returns and branch stock. Below: about, specifications, help, reviews, related products. Text that
only repeats the name is hidden. A pay-bar style dock appears when the inline button scrolls away.

## Cart
Grey page, white cards. Title, count and "Add items" → delivering-to row → lines → free-delivery progress → summary (savings band, bill,
coupon) → help → more products. Under the minimum order, the progress bar sits above the checkout button on phones and in the summary on
desktop, the button is off, and free delivery is not mentioned until the minimum is met.

## Checkout
Grey page, one white card per step, 16px apart. On phones the store header, tabs and footer are hidden; the bar has back, "Checkout" and a green
shield. Progress → your order → delivery address (the known place with "Change", or the two choice rows and the fields) → contact → review and
payment: method, delivery instructions, coupon, offers opt-in, bill. Errors under each field. The pay bar names the action. The placed-order screen
shows a tick, progress, number and total, items and next steps.

## Delivery sheet
"Where are we delivering?" → current place → saved addresses → "Use current location" and "Choose on map" → "Or enter your area" with emirate and area →
save. Nothing else: no storage note, no data-source fold. Map credit stays on the map itself, where its licence requires it.

## Account
Grey page, white cards. Sign-in: title, reason, three benefits, email, "Continue", code step. Home: profile → four shortcuts → recent orders →
rewards, addresses, reminders, preferences → sign out. Orders: search, status chips, order cards. Order: status with recorded times, items with
rating, bill, buy again, help. Never claim delivery or an arrival time: the system records pending, confirmed, packed, dispatched, cancelled and
refunded only.

## Content pages
White page, 65-character measure, heading then sections. Contact and about use `well` cards with an icon.

## Shared rules
One h1 per page, main landmark, skip link. One fixed bottom region at a time. Existing URLs, metadata and structured data do not change.
