# Storefront errors and checkout stops (2026-12-29)

Every open PostHog issue and every "What stopped people at checkout" row from the last 30 days was read against the API's logs. Times are UAE.

## What the errors were

| Seen | Cause | Now |
| --- | --- | --- |
| Timeouts, "Catalog service unavailable", pool wait errors about a minute after releases | Connections open slowly and the driver opens two at a time, so requests waited for one. At the 29 Dec 00:35 failure 8 to 11 were in use, against a limit of 20 for each database member, and the wait was 6.2 seconds. | Ten kept open (was five); the first page's reads run before the server accepts visitors |
| Searches and home page rows empty after releases | The search set-up was re-read every 30 seconds, in front of the shopper; one slow read emptied the search | The last good copy is used while one refresh runs; a staff save still applies at once |
| Database time limit passed on `/api/products`, brands and the sitemap | The category was looked up for every product in the shop before sorting | Visible categories are read first; the category is attached only to the page shown |
| `/api/products` answered 500 for a slow database | The older routes had no rule for it | 503, as on `/api/v1` |
| 27 Dec 03:00, 20 seconds of refused connections | On the database host's side; cause not known | Search set-up and brands fall back to their last copy; other reads still fail |
| 28 Dec 23:35, timeouts on product pages | No logs and two zero processor readings: the API host appears to have stalled | Not fixable in code |
| 28 Dec 18:25 and 18:42, home page timeouts | No release near them, no error in the API log and a normal processor reading. Not known; the lighter product queries may help | Watch after release |
| SetupCheckLive, SetupCheckNode, SetupCheckCustom, TrackingCheck | Tests of the error reporting itself | Can be resolved |
| Two product page errors with no type, 27 Dec 00:40 | Twenty minutes before the error reporting change was opened, so probably its testing; not proven | None since |

## What stopped checkouts

| Row | Cause | Now |
| --- | --- | --- |
| RATE_LIMITED 9 | All on the street name lookup, none on placing an order. Mostly the pause after the lookup provider refused us | A second shopper waits up to 2.5 s for a turn; during a provider outage the reason recorded is SERVICE_UNAVAILABLE, so those lookups appear under Error tracking and no longer in this table |
| coordinates 7, address 1, buildingname 1 | Four visitors, all before PRs 285 and 286 changed the map pin | None recorded since |
| INVALID_REQUEST 1 | A price check at 27 Dec 00:39, same window as the untyped errors above | Not traced |
| SERVICE_UNAVAILABLE 1 | 5 December, older than the logs kept | Not traced |
| MINIMUM_ORDER 1 | The shop's minimum order rule; the page says so | Working as intended |

## Evidence

On 6,000 made-up products, 80 combinations of sort, filter, paging and grouping returned identical rows in identical order for shoppers and staff.
Average time for shopper lists fell from 159 ms to 12 ms, and the brand list from 178 ms to 11 ms. This is a local database, not Atlas.

## Limits

- The API runs on Render's free plan with 0.15 of a processor. The Atlas tier was not confirmed.
- The free lookup provider refused the server on 28 December. `GEOCODING_PROVIDER=geoapify` with a key is already supported.
- A release now takes up to 10 seconds longer to go live while the first reads run. The log line is `storefront_warmed`.

Rollback: revert the commit. No data, index, contract or setting changes; `geocoding_limits` gains an optional `failingUntil` date that older code ignores.
