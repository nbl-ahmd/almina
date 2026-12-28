# Delivery map opens at the shopper (2026-12-28)

What UAE sites do (seen 28 Dec 2026): myAster asks for the location on arrival, centres its map there, and labels the pin "Your order will be delivered here. Move pin to your exact location". Deliveroo asks when the location button is tapped. Talabat, Careem and noon Minutes refused an automated visit.

- Opening the map without a known spot asks for the location and moves there. The device answers with GPS, or with its quick network (Wi-Fi and mobile) fix when GPS cannot.
- Refused or unavailable: the map opens in the middle of the shopper's emirate and says so. That spot cannot be confirmed until the map is moved.
- A location that arrives after the shopper has moved the map is ignored.
- IP address location is not used: it often names another emirate.
- The "free within N km" line shows only when the spot is inside that circle. Outside it, delivery can still be free by emirate, so the old line misled.
- Arabic: the pin was drawn one pin width (36px, about 40 m at street zoom) left of the spot that was saved, and the zoom buttons covered "my location". Both fixed; a browser test compares the drawn tip with the map centre.
- Street name lookup down or busy: seen live on 28 Dec from 22:23, every request refused within 0.3 s while the same service answered elsewhere. The map could not be confirmed without it. When checkout holds a typed address, the pin can now be confirmed and keeps that address. The API logs `geocoder_refused` with the provider's status, or `geocoder_unreachable`, never the coordinates. A keyed provider (`GEOCODING_PROVIDER=geoapify`) is already supported if the free one stays unreliable.

## Layout (after the owner's noon, LIFE, Talabat, Keeta and myAster screens)

- The map fills the screen; a rounded panel over its foot holds the address and one main button. The button zooms in when the map is too far out, then confirms.
- "Use current location" floats on the map with its words. A blue dot shows where the device is, apart from the pin.
- Zoom buttons show with a mouse only; phones pinch or double-tap. The OpenStreetMap credit stays visible above the panel.
- Until the shopper has chosen a spot, the panel says how to choose one and never shows the address of the default spot.
- No search box yet: it needs a provider that allows it (see `GOOGLE_MAPS_PLAN_2026-12-28.md`).

## Parts loaded on demand (29 Dec 2026)

A tab opened before an update, or a weak connection, can fail to download the map's file. That error used to replace the whole page with "Unable to load this page". Parts loaded on demand now go through `loadPart`: one retry, then a small message with a refresh button in that part only. Checkout saves complete typed details before that refresh.
