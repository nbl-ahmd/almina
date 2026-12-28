# Checkout: the map pin is optional (2026-12-28)

- A full written address (emirate, area, street, building) is enough to review and place a retail order. The API never required a pin: `CHECKOUT_REQUIRE_DETAILS` is not set in production, only the web refused. Leave it unset, or it will refuse these orders.
- A pin outside the UAE is still refused. If the pharmacy's delivery areas are on and need a pin (`DELIVERY_LOCATION_REQUIRED`), the shopper is asked for it beside the location buttons.
- After a successful review the typed details stay in the tab (`sessionStorage`), so a look back at the basket does not lose them. A delivery spot saved since then wins. Cleared once the order is placed or paid.
- Staff see "No map pin" on open orders without one, with a note to confirm the location before dispatch.
- `checkout_quote_shown` carries `has_pin` (yes or no only).
