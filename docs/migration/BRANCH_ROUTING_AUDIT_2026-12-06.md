# Branch routing, delivery fee and branch-account audit — 6 December 2026

Scope: the routing / fee / branch-login system on `claude/branch-routing` (PR #160) compared with (a) what production
runs today (`master` before the PR) and (b) common practice in multi-store delivery e-commerce (zone and nearest-store
dispatch, server-side pricing, shared store terminals). Findings come from reading the code and running the tests; the
industry points are general practice, not citations of a specific vendor. Owner constraint added today: **a branch
login is the only account a store needs; all staff of that branch share it. There is no separate staff account.**

## 1. Versus production today

| Area | Production (master) | This branch | Risk |
|---|---|---|---|
| Routing | read-time area router (`active`, `areaIds`), recomputed on every read; polygon zones refuse pins outside | Same behaviour until an admin chooses a mode. New modes stamp a decision on each order at checkout | Low: additive, `mode: legacy` is the old behaviour |
| Old orders | n/a | Never re-routed or rewritten (optional backfill only copies polygon owners; not run) | Low |
| Delivery fee | emirate table + free-above (subtotal before coupons) | Unchanged, plus an optional free-delivery circle (off by default) | Medium, see 2.1 |
| Quote cost | zone settings read only when zones used | one extra small `delivery_controls` read per quote | Negligible |
| Branch login | created with zone + map pin | created with name, login, password, areas; pin optional | Low |
| Zones | main setup | hidden behind an advanced link; data untouched | Low |

Verified: lint, typecheck, unit, API, 265 integration tests, Playwright (branch accounts, delivery zones, routing).

## 2. Findings, most important first

1. **Free-delivery circle trusts the customer's pin (medium).** The fee is waived from a pin the browser sends; nothing
   compares it with the typed emirate/area. Someone far away could send a pin inside the circle. Polygon zones had the
   same trust, but a spoofed pin there still paid the zone fee. Common practice is to geocode/validate the address on the
   server or at least bind the offer to the declared region, and to keep the reason on the order.
   *Recommended:* apply the circle only when the typed emirate matches the circle's emirate, and store
   `{rule:'radius', distanceM}` on the order so staff can see why delivery was free.
2. **The order does not record why delivery was free (low-medium).** Today a zero fee looks like free-above. Same fix.
3. **Shared branch login: only the last 5 devices get push alerts (medium for busy stores).** `pushDevices` keeps the
   newest 5 subscriptions per account. A store where several staff phones plus a counter tablet share the login will
   silently lose the oldest. *Recommended:* raise the cap (for example 15) and show the device count on the branch card.
4. **No per-person accountability (low, by owner choice).** Status changes record the branch login id only. Industry
   practice for shared terminals is a name or PIN prompt. Not needed if the owner accepts branch-level accountability.
   Changing the branch password already signs every device out, which covers staff leaving.
5. **Legacy "staff accounts" still exist in the model (low).** Area/nearest routing refuses to turn on while an active
   non-branch account has no branch, and eligibility counts any active account with a branch id. With one login per
   branch this only matters if old staff accounts remain. *Recommended:* a one-click "disable legacy staff accounts"
   action and rewording the warning to "old staff logins"; the guard itself should stay (it stops silent loss of access).
6. **Fee rules are simple (note).** Flat fee per emirate, free above a basket value measured *before* coupons. Many
   shops measure after discounts; this is existing production behaviour and was not changed. There is no distance-based
   fee; the circle is binary (free or normal).
7. **No escalation when a branch does not respond (gap vs. order-management practice).** An order sits with its branch
   until someone acts; administrators see it but are not alerted after N minutes. *Recommended:* alert administrators
   (and optionally auto-offer reassignment) for orders pending longer than a set time.
8. **Distance is a straight line and ignores opening hours and capacity (known).** Fine for one emirate.

## 3. What matches common practice

Deterministic fallback chain with no unrouted order; decision stored once with its reason; eligibility before ranking
(enabled and has a login); manual override with audit and a staff-only alert; compare-and-set reassignment; server-side
price, fee and total with the quoted total bound to the order by hash; kill switch (mode Off / All branches); additive,
idempotent migration with a documented rollback.

## 4. Status

Implemented the same day (owner approved): findings 1 and 2 (the circle also needs the typed emirate to match, default
Ras al-Khaimah and editable; the order stores `totals.deliveryWaiver = {rule:'radius', distanceM}`), 3 (push devices per
login raised from 5 to 15), and 5 (the warning now says "old staff logins" and links to Team & access to disable them;
the safety guard is kept). Findings 4, 6, 7 and 8 are unchanged: 4 and 6 are owner choices, 7 (admin alert when an order
is not acted on) is the recommended next feature. Nothing in production was touched.
