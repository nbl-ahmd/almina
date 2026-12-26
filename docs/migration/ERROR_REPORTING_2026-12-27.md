# Error reporting — 27 December 2026

PostHog had saved no exception in 30 days. Ingestion works (a labelled test, `TrackingCheck`, arrived). The gaps were in the shop:

| Fault | Before | Now |
|---|---|---|
| API failure (5xx), uncaught error | Render log only | Render log and PostHog `$exception` (`service: api`) |
| Page, action or route failing on the web server | Vercel log only | PostHog `$exception` (`service: web`), through `instrumentation.ts` |
| Crash caught by an error screen | Nowhere | PostHog `$exception`, only with the shopper's permission |
| Refused checkout or coupon | `409` with no reason | Log has `errorCode`; PostHog gets `server_refusal` with `error_code` |

Server reports carry the error class, our file and function names, a route with identifiers removed, and a status. Never the message, address,
query, body, IP, user agent or account. They describe our code, not a visitor, so they do not depend on the cookie choice.
Browser crash reports still need permission, as the privacy page says. Staff screens are not measured in the browser.

**Switch on:** the web uses its existing `POSTHOG_PROJECT_KEY`. The API stays off until the same public `phc_` key is set on the Render service `almina`.
**Limits:** at most 30 reports a minute per server process. Web frames point at built files until source maps are uploaded.
**Switch off:** remove the key from that service.

**Entry points:** production starts `backend/server.js` (Render `npm start`), not `apps/api/src/server.ts`. Both create the reporter; a change to one must reach the other.
