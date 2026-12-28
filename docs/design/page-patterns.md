# Storefront pages

Components: [components.md](components.md). The app in brackets is where the flow comes from.

## Home (Talabat pharmacy home)
Header with plain "Deliver to" address text and search → campaign carousel → "Shop by care" category tiles (one swipeable row on phones, starting at the page margin) →
essentials shelf → collection cards (one colour each, pack in a round window) → more shelves (one swipeable row on phones,
five or six across on desktop) with "View all ›" → skincare routine (heading above; rows on
phones, one card per step across the full width from 900px) → brand tiles → one help row → footer. Section descriptions are hidden on
phones. On phones a basket bar floats above the tabs once the cart has items.

The homepage alone has a floating WhatsApp button at the bottom right in both languages, above the tabs and basket bar and under
sheets and popups. Carousel frames are 2:1 below 900px and 16:5 from 900px whatever the artwork's size.

## Listing, category, search (Talabat / Blinkit)
Title and short description → filter pill + category chips (scrolling row) → result count and sort pill → tile grid (two on phones,
176px minimum on desktop: five to six a row) → pagination pills only when there is another page.
Search shows the query chip and the same grid; empty results offer categories.

## Category hierarchy
Once a main category exists, the desktop header's "Shop by category" opens a three-column menu (main categories,
sections, subcategory tiles) and a main category page lists all its products under its banner with section chips.
`/categories` shows a left rail of main categories (round picture,
name, coral edge on the current one; on the start side, so it mirrors in Arabic), a 4:1 banner or tinted name header, one
card per section with round subcategory tiles (3 columns on phones, 4 from 600px, auto-fill from 900px) and a final card
of sections without subcategories. Section and subcategory lists carry a row of round subcategory chips. A subcategory with
nothing on sale is not offered.

## Product detail (1mg)
Adverts land here, so on a 412x839 phone the price and **Add to cart** sit above the cookie banner in both languages, and nothing opens by itself.
Grey canvas. White section: gallery in a `well` (phones: `clamp(208px, 32svh, 340px)` high) with save and share circles at its top end, zoom at the
bottom end and a "1 / 4" pill with arrows at the bottom start; thumbnails from 900px only. Then brand · category, name (h1), one price row (price, former
price, lime save sticker, stock at the end), quantity stepper pill + coral "Add to cart" pill (no price inside it; "Go to cart" once added, no icon),
and one quiet payment line that names only methods checkout really offers. Then two info rows: delivery in Ras Al Khaimah and returns.
Pack or summary text that only repeats the name is hidden. No SKU line, no extra cart or contact links. Further white sections: overview/specifications
tabs, help, reviews, up to 6 related tiles. Descriptions: 16/700 section headings, 15px body, bullets, questions as smaller headings.
Latin product names stay left-to-right but align with the Arabic page. Phones: sections edge to edge between grey bands; a pay-bar style purchase dock
appears when the inline action scrolls away.

## Cart (Talabat)
Back circle · "Your cart" + count · "Add items" pill. Delivery row (yellow when no area yet). Lines with steppers. "Order summary":
savings band, bill, coupon, note on when totals are final. Pay bar: item total + "Proceed to checkout". Help and recommendations below.

## Checkout (1mg / Zomato)
Back · "Checkout" · secure label; step indicator (coral current, green complete). "Your order" section. Delivery: "Delivering to" row
when a place is known (address fields behind "Edit address details"), otherwise two choice rows (current location, choose on map) →
"or type the address" → address fields with a one-line delivery pin → building/flat/note. Errors under each field. Contact section. Review &
payment: payment choice cards, delivery instructions, coupon, bill with "To pay". Pay bar states the action ("Review order",
"Place order").

## Address sheet (Zomato "Select an address")
Bottom sheet: grabber, "Where are we delivering?", current saved place card, saved addresses, "Use current location" and
"Choose on map" as choice rows, "or enter your area", emirate + area fields, save. Map view is full screen with a fixed centre pin and
a confirm pill.

## Account (1mg sign-in, Swiggy and Flipkart account)
Sign-in: grey canvas, one white sheet: title, short reason, three benefit tiles (orders, ratings, faster checkout), email field, coral
full-width "Continue", code step with resend timer.
Account home: profile card → four shortcut tiles (orders, saved, addresses, help) → three recent orders → rewards, addresses,
reminders, preferences → sign out.
Orders (`/account/orders`): search, progress chips, order cards (status first, up to two lines, total, rate and buy again).
Order (`/account/orders/<number>`): status and progress steps with recorded times, items with star rating, bill, buy again, help.
Ratings are written only here, in a sheet with five labelled stars; the product page shows published reviews and links to My orders.
Never claim delivery or an arrival time: the system records pending, confirmed, packed, dispatched, cancelled and refunded.

## Content pages
About and contact are cards led by a drawing. Others: white canvas, 65-character measure, h1 → sections; any actions use the same pills.

## Shared rules
One h1 per page, main landmark, skip link. One fixed bottom region at a time (tabs, purchase dock or pay bar). Existing URLs, metadata
and structured data are unchanged.

## Enclosed checkout (Baymard)
On phones the checkout hides the store header, tabs and footer: a white sticky top bar (back circle, "Checkout", green shield) is the only
chrome; the cart hides the footer. Desktop keeps the logo bar and footer. The order-placed screen follows the "Order placed" component.

