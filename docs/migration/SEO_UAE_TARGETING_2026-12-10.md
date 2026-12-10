# Search copy: UAE as well as Ras Al Khaimah (10 December 2026)

## Why
The owner asked to rank for searches that do not name Ras Al Khaimah. Orders are delivered to every emirate (see `/shipping`),
but generated titles and descriptions named only Ras Al Khaimah.

Evidence (Search Console, 12 Nov - 9 Dec): clicks already come mostly from searches with no place (exact product names, barcodes);
only 13 queries contained "khaimah". So the old wording did not block general searches by itself. Broad terms such as "whey protein"
are also held back by subcategory pages Google had not crawled (subcategories created about 1 Dec), few products in the range and
far less authority than national retailers. Wording alone will not change that.

## Changed (generated copy only; staff-written SEO fields and brand copy still win; no data written, no URL changed)
- Product title: `Buy <name> Online in UAE`; description names UAE and Ras Al Khaimah.
- Category title: `<name> Products Online in UAE & Ras Al Khaimah` (no "Buy": many categories are conditions such as Fever).
- Brand title: `Buy <brand> Products Online in UAE & Ras Al Khaimah`, now also for saved brand pages whose title is only the brand name.
- Home title and description, organisation `areaServed` (adds United Arab Emirates).
- `/categories` links every stocked section and subcategory.
- Local pages (`/ras-al-khaimah/...`) are unchanged.

This widens the 5 December strategy (Ras Al Khaimah first) rather than replacing it.

## Not covered
Products with a stored `seoTitle` that differs from the name keep it (17 of 40 sampled live products; several look like old
import names). Clearing those is a catalogue data change that needs the owner's approval.

## Check after four weeks (about 7 January 2027)
Compare Search Console for non-"khaimah" queries and for "pharmacy ras al khaimah" positions. If local positions fall, revert the
title wording (this commit); nothing else depends on it.

## Not done by code
Request indexing for key subcategories; local inventory feed (65 free local listings disapproved for missing inventory); product
photos and GTINs; backlinks and reviews.
