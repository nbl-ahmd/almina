# Checkout: the map pin stays required and is easier to set (2026-12-28)

Why required: UAE addresses have no postal code and inconsistent street numbers. Of the last 8 orders, the area was recognised for 4 of 5 with a pin and 0 of 3 without.

- When only the pin is missing, Review opens the map itself. Confirming there sets the spot and leaves the typed address alone, unless the pin is in another emirate.
- A pin taken from the device asks "Is the pin on the right building?" and opens the map on it.
- After a failed try (a missing-pin message or a location error) the shopper can choose "I can't set my location". The order goes through without a pin; the order page and the staff email say to confirm the location before dispatch.
- That way out is not offered when the pharmacy's delivery areas need the spot (`DELIVERY_LOCATION_REQUIRED`).
- Leave `CHECKOUT_REQUIRE_DETAILS` unset on the API, or it will refuse those orders.
- After a successful review the typed details stay in the tab (`sessionStorage`), so a look back at the basket does not lose them. A delivery spot saved since then wins. Cleared once the order is placed or paid.
- `checkout_quote_shown` carries `has_pin` (yes or no only).
