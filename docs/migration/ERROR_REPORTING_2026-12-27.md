# Error reporting — 27 December 2026

PostHog had saved no exception in 30 days. Ingestion works (a labelled test, `TrackingCheck`, arrived). The gaps were in the shop:

| Fault | Before | Now |
|---|---|---|
| API failure (5xx), uncaught error | Render log only | Render log and PostHog `$exception` (`service: api`) |
| Page, action or route failing on the web server | Vercel log only | PostHog `$exception` (`service: web`), through `instrumentation.ts` |
| Crash in the browser | Only with permission, and not from error screens | PostHog `$exception` for everyone; without permission, reduced (below) |
| Refused checkout or coupon | `409` with no reason | Log has `errorCode`; PostHog gets `server_refusal` with `error_code` |

Server reports carry the error class, our file and function names, a route with identifiers removed, and a status. Never the message, address,
query, body, IP, user agent or account. They describe our code, not a visitor, so they do not depend on the cookie choice.
Browser crashes are reported whatever the shopper chose (owner decision, 27 December 2026; no legal review recorded). Without permission a report keeps
the kind of fault, the place in our script files and the browser type: no message, page address, referrer or campaign. Do Not Track and Global
Privacy Control still stop it. Staff screens are not measured in the browser.

**Switch on:** the web uses its existing `POSTHOG_PROJECT_KEY`. The API stays off until the same public `phc_` key is set on the Render service `almina`.
**Limits:** at most 30 reports a minute per server process. Web frames point at built files until source maps are uploaded.
**Switch off:** remove the key from that service.

**Entry points:** production starts `backend/server.js` (Render `npm start`), not `apps/api/src/server.ts`. Both create the reporter; a change to one must reach the other.

**Order source without permission:** `checkout_confirmed` carries `order_source`, `order_medium`, `order_campaign` and `order_referrer` from page memory.
It is an anonymous count in PostHog. The order record itself still keeps a source only with permission.

**Format:** send traces as `type: 'raw'`. PostHog stored our `resolved` traces but never grouped them (`$cymbal_errors: missing field raw_id`),
so they were missing from Error tracking and from alerts.
