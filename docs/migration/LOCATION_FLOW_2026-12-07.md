# Location permission and delivery-location flow — 7 December 2026

Branch `claude/location-flow`.

## The bug
Customers tapping "Use current location" were never asked for permission and were told "Location is blocked for this site".
`Permissions-Policy` was `geolocation=()` on every path, re-opened to `(self)` only for a fixed list of storefront paths. The
delivery chip is in the header of every page, so on any page missing from the list (brands, health guides, collections, sections,
Arabic pages, and the new `/ras-al-khaimah/*` local pages) the browser refused at once without a prompt, and the app read that
refusal as the customer's own block. Confirmed on production before the fix: `/` and `/checkout` sent `(self)`, `/brands` and
`/ras-al-khaimah/al-marjan-island` sent `()`.

## Changes
- `lib/security/permissions-policy.ts`: location allowed for this origin by default, closed only for `/admin`. Camera, microphone and
  payment stay closed everywhere. Next applies the last matching rule, so the catch-all comes first (tested).
- `lib/location/access.ts`, the single geolocation path now used by the delivery sheet, checkout and the address pin picker:
  - precise GPS first; on timeout or no fix (never after a refusal) one quick network-based fix;
  - a refusal is diagnosed only after it happens (no await before the browser prompt): `policy` (the page forbids location, a site bug,
    logged with `console.warn`), `denied` (the customer blocked the site) or `unshared` (prompt dismissed, or location off for the
    device or the browser app), each with its own steps;
  - approximate fixes (over 150 m) ask the customer to move the pin.
- Delivery map: opens inland on Ras Al Khaimah city at zoom 14 (it opened on the coastline at zoom 12, where no address can be confirmed),
  and offers "Zoom in here" while the pin is too far out to confirm.

## Not changed
No public place search: the geocoder's usage policy forbids autocomplete, and it would share the admin lookup quota. Server-side
validation of delivery points, serviceability and checkout totals is untouched.

## After deploy
Nothing for customers to do: a policy refusal is never stored as a site permission, so the prompt simply starts appearing.

## Checks
Unit tests (location access, policy rules), lint, typecheck, `next-checkout` and `delivery-zones` browser suites (29 passed),
headers on `/`, `/brands`, `/ras-al-khaimah/al-marjan-island`, `/checkout` (`self`) and `/admin` (`()`), and the sheet at 375 px.
