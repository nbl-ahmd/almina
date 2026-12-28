# Google Maps with the free map as fallback (planned, not started)

Owner's decision, 28 Dec 2026: move the shopper's map to Google Maps later. When the free allowance is used up, the shop goes back by itself to the free map in use at that time. No charges and no interruption.

## Rule
Google is an upgrade on top of the free map, never a replacement. The free map stays installed, tested and up to date. Every Google request must first be allowed by our own counter. If the answer is no, late or unclear, the shopper gets the free map.

## What counts
Google counts each product separately and gives each its own free monthly amount: about 10,000 a month for Essentials products such as map opens and search requests (checked 28 Dec 2026, recheck before building). One map opening may also use search requests and an address lookup.

## Three layers against charges
1. **Our counter.** One record per product and month in MongoDB, increased before Google is used (atomic, shared by all servers). Stop at 80% of the free amount. Counting starts early and never refunds a failed load, so we always count more than Google does. If the database cannot answer, use the free map.
2. **Google's daily limits.** A requests-per-day limit on every enabled product. Daily limit x 31 must stay below the free monthly amount: 300 a day gives at most 9,300. All other Google products stay switched off.
3. **Key restrictions and alerts.** The browser key works only on alminapharmacy.com and only for the enabled products; the server key stays on the server. Budget alert at the lowest amount. Alerts warn, they do not stop spending.

Google says its limits are not designed as a spending cap for the whole project, so layer 1 is required, and "no charges" is a strong safeguard rather than a guarantee from Google. The month must follow Google's billing month: confirm its reset time zone before building.

## Behaviour for shoppers
- The map provider is chosen when the map opens and does not change while it is open.
- Google script blocked, slow (over about 4 seconds), or refusing the key (`gm_authFailure`): the free map opens at the same spot with the same pin.
- On the free map the search box is hidden, or uses the free provider in use at that time.
- Google search results are only shown on a Google map, as its terms require. Only the confirmed spot and the shopper's own address are saved. Check Google's storage rules for addresses before building.
- A switch in the server settings turns Google off at once.

## Build order
1. Put both maps behind one shared interface (`start`, `target`, `onSettle`), keeping today's map as the first provider.
2. Counter, limits and the off switch, with the free map still showing to everyone.
3. Google map and search box behind the switch.
4. Test the fallbacks: limit reached, script blocked, key refused, database down, month change, two shoppers at the last allowed request.
5. Compare Google search with the free data on 12 local places (free data found 9; missed Julphar Towers, Al Seer Tower, Sheikh Saqr City). Continue only if it is clearly better.
6. Turn on, then watch the counter against Google's own report for the first two weeks.

## Needed from the owner
A Google Cloud account with a bank card, created by the owner. The owner enters the card details; we never handle them.
