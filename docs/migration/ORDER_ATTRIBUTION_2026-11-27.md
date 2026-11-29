# Marketing source on orders — 27 November 2026

Branch `claude/order-attribution`, on top of `claude/analytics-posthog` at `538f1ed`
([pull request 134](https://github.com/nbl-ahmd/almina/pull/134)); merge after it. Not deployed. Additive only: no migration,
backfill or index.

## What it is for

Judging which campaigns sell from the orders themselves. Browser analytics undercounts (blockers, closed tabs); an order in MongoDB
does not. **This is not complete either:** only shoppers who allow it are recorded (see [coverage](#coverage-and-limits)).

## Stored data

One optional field on a retail order, written inside the existing checkout transaction:

```
marketingAttribution?: { source?, medium?, campaign?, referrerDomain? }
```

| Field | From | Rule |
|---|---|---|
| `source`, `medium`, `campaign` | `utm_source`, `utm_medium`, `utm_campaign` | 1–100 letters, digits, space and `_ . ~ + -`; no run of 7 or more digits; trimmed and lowercased |
| `referrerDomain` | referring site's host name | a domain name only; no path, port or IP address; leading `www.` dropped |

Never captured: `utm_term`, `utm_content`, click identifiers, full addresses, search words or personal data. An absent field means
direct arrival, no permission, a trade order, or an order from before this change. The rules live in
`packages/contracts/src/marketing-attribution.ts` and run in the browser, the web gateway, the API and the report.

A run of 7 or more digits is treated as a phone number, so numeric ad-platform identifiers and tags such as `sale_20261127` are
dropped. Write dates with separators (`sale-2026-11`).

## Guarantees

- Not part of the idempotency fingerprint (cash or card), totals, quote hash, stock or checkout response. A retry with a different
  or invalid value replays the original order; the first submission's value is kept.
- Invalid input is discarded by the contract and never refuses a checkout.
- Trade orders never store it. Staff order views do not return it; only the administrator report reads it, in aggregate.
- Orders without the field read as before.

## Consent

Recorded only when all of these hold: `ORDER_ATTRIBUTION_ENABLED=true`, the shopper chose **Allow** on a control that showed the
order wording, and the browser sends neither Do Not Track nor Global Privacy Control. Anonymous cookieless analytics is not
permission. The gateway checks the permission header and privacy signals again.

- Two controls show the wording while the feature is on: the footer usage panel and, when analytics is configured, the first-visit
  question. **Decline** on either refuses all optional reporting, as before.
- Earlier permissions did not mention orders. While the feature is on, a shopper who allowed before is asked again by both controls;
  their reports and analytics continue meanwhile. An earlier refusal stands.
- Permission is stored as `almina.order-source-consent.v1`, beside the usage choice `almina.optional-usage.v2`. The arrival is held
  in page memory until permission exists, then in `sessionStorage` (`almina.order-source.v1`) for up to 24 hours. Withdrawal removes
  it. A full reload before choosing loses it.
- The latest tagged or external arrival in the tab wins. A direct or in-site visit keeps it. Returns from
  `checkout.stripe.com` and `accounts.google.com` are ignored.
- The privacy page gains "Where your order came from" while the feature is on.

**Owner decision to confirm:** whether this wording and opt-in basis satisfy UAE personal-data and health-data rules (an order can
reveal a health condition). No legal review has been recorded. The Arabic sentence in the first-visit question needs a native
reader's review. Without analytics configured, the footer panel remains English only.

## Report

Administrator → **Website content & local growth** → **Reports** → **Orders by marketing source**, over 7, 30 or 90 days, retail orders only:

- Orders and order value leave out cancelled, refunded, unpaid or expired card orders and test card payments. Partial refunds are
  not subtracted.
- Dispatched orders and value, and a cancelled-or-refunded count.
- Without `utm_source`, the referring domain is the source (marked "Referring site").
- The 50 highest-value rows, the rest combined, and "No source recorded".

It extends `GET /admin/growth/metrics` (administrator only) with an optional `orderSources` field. Its figures differ from "Orders
placed" above it, which includes cancelled and unpaid orders.

## Deploy order

1. Deploy the API (Render), including a rebuilt `backend/commerce/dist`.
2. Deploy the web app (Vercel) with `ORDER_ATTRIBUTION_ENABLED` unset.
3. After checking checkout, set `ORDER_ATTRIBUTION_ENABLED=true` and redeploy the web app.
4. Verify on staging first: open `/?utm_source=test&utm_medium=check&utm_campaign=release`, allow in the first-visit question or the
   footer, place an order and check the report. On the live shop the same check creates a real order: it takes stock, notifies staff and appears in reports.
   Tell staff beforehand and cancel it afterwards (restocking follows the active commerce policy), or wait for the first real
   campaign order instead.

If the web app ever sends the field to an older API, the API refuses the request before writing, and the gateway sends the same order
once more without it. Do not rely on this in place of the order above.

## Rollback

1. Unset `ORDER_ATTRIBUTION_ENABLED` and redeploy the web app: capture, panel wording and privacy section stop; nothing is forwarded.
2. Revert the code if needed. Stored fields are ignored by older code and need no removal. Older API code returns them in the legacy
   staff order view, which is harmless. Removing them is optional and, if ever wanted, is a separate reviewed `$unset`.

## Coverage and limits

- Only shoppers who allow it are recorded. With analytics configured they are asked on their first visit (never during checkout);
  without it the only control is the footer, so most sales will show "No source recorded".
- One browser tab, one visit: a shopper who returns later, or in another tab or app, is not attributed.
- Tags are typed by whoever builds a link and anyone can invent them. Use the report as an indication, not as billing evidence.

## Relationship to browser analytics

Both use `validCampaignTag` from the contracts module, so one rule decides what a campaign tag may be; orders additionally trim and
lowercase it. Analytics events are unchanged. The first-visit question, footer panel and privacy page now serve both features, and
each works with the other switched off.

## Verification

- `tests/order-attribution.test.ts` (rules, browser permission, gateway) and `tests/order-attribution-integration.test.ts`
  (checkout, replay, concurrency, invalid input, card checkout, old orders, report, access control) on a disposable replica set;
  `tests/wholesale-integration.test.ts` covers trade orders.
- On top of the analytics branch (27–29 November 2026): typecheck, lint, `build:commerce` and the web build pass;
  `test:unit` 388 passed, 3 skipped, none failed; `test:integration` 272 of 272.
- Browser, with `ORDER_ATTRIBUTION_ENABLED=true` on the synthetic checkout and analytics servers: temporary Playwright specs with
  the `analytics`, `telemetry`, `search`, `next-checkout` and `stripe-checkout` specs, 76 passed. They covered both permission
  controls, refusal, re-asking an earlier permission, privacy signals, cash and card request bodies and headers, gateway removal
  without permission or under Do Not Track and GPC, tags surviving the `/productdetails/:id` redirect, the first-visit question at
  360 and 1280 px, and the privacy sections with the switch on and off. An earlier attempt was interrupted by the machine and
  discarded.
- The screenshots showed the report table breaking values mid-word on wide screens. After the fix, the temporary report and
  attribution specs passed again (13), with the report checked at 360, 390, 768 and 1440 px.
- Temporary specs and server switches were then removed. The same existing specs pass with the feature off (63).
- The default browser suite therefore exercises the switched-off path only.
- Not verified: a deployed environment, a real PostHog project or card provider, real campaign traffic, or the Arabic wording.
