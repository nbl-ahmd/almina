# Branch order routing — 6 December 2026

Owner requirement: every order reaches a branch (or the administrators) by a rule the owner chose, the
decision is recorded on the order with its reason, nothing is ever unrouted, and administrators always
see everything. Choosing areas for a branch only decides routing; customers can still order from anywhere.

## What existed before

- Branch registry and store logins (`growth_settings/order-routing`, `users.accountType='branch'`).
- Polygon delivery zones (`delivery_zones`) that also decide **fee and serviceability**. When zone mode is on, a pin
  outside every polygon is refused (`ADDRESS_NOT_SERVICEABLE`), and the order gets `deliveryAssignment`.
- A named-area router (`active` + `areaIds` over `rakDeliveryAreas`) that was applied **at read time**: editing the
  policy silently re-routed every order that had no stored assignment.
- Reassignment (`PUT /orders/:id/branch`) only for polygon orders, with fee re-check.

## Research summary (industry practice, applied)

General practice in marketplace and multi-store delivery systems (zone-based dispatch such as store catchment areas,
nearest-store selection used by pizza and grocery chains, and order-management systems with routing rules):

| Practice | How it is applied here |
|---|---|
| Zone/catchment routing: a region belongs to one fulfilment node | Mode **By area**: each named delivery area is owned by at most one branch (schema-enforced uniqueness). |
| Nearest-node routing by great-circle distance, with stable tie-breaks | Mode **Nearest**: haversine distance to the branch pin; ties by branch priority, then branch id. |
| Eligibility before ranking: only nodes that are open and can actually receive are candidates | A branch is *eligible* only if enabled **and** it has an active receiving login. Computed server-side at decision time. |
| Deterministic fallback chain, never "unassigned" | rule match → default branch → best remaining branch by priority/id → administrators. See below. |
| Decide once, store the decision and its reason (snapshot), never re-derive from live config | `order.branchRouting` is written inside the checkout transaction. Editing the policy never moves existing orders. |
| Idempotent assignment | Decided in the same transaction as the order insert, so an idempotent checkout replay returns the stored order and never decides again. Reassignment is compare-and-set on the current owner. |
| Manual override with audit trail | Admin reassignment: required reason, expected-owner check, open-status guard, append-only `assignmentHistory`, `order_routing_audit` row, staff-only alert. |
| Operational kill switch | Mode **All branches** (geo rules off) and **Off** (previous behaviour). |

No external system was copied; these are the commonly documented patterns, adapted to this codebase's constraints.

## Data model (additive)

`growth_settings/order-routing` (all new fields optional; old documents parse unchanged):

- `mode`: `legacy | area | nearest | all`. Absent ⇒ derived from `active` (`true` ⇒ `area`, else `legacy`).
  `active` is now derived from `mode` (`area`/`nearest` ⇒ true) so the five legacy readers cannot disagree with it.
  When `mode` is present it is the setting; a stale `active` sent with it is ignored.
- `fallbackBranchId`: the **default branch** (re-used, not duplicated).
- `branches[].priority` (0–1000, default 100, lower is preferred): nearest tie-break and fallback order.
- `branches[].enabled`, `areaIds`, `location`: unchanged.

`delivery_controls/zones.acceptOutside` (default `false`): owner opt-in, see decision 1.

`orders.branchRouting` (new, only on orders created after this release or backfilled from zone assignments):

```
{ version:1, branchId:uuid|null, rule:'zone'|'area'|'nearest'|'all'|'default'|'priority'|'admin'|'manual',
  reason:string, mode, policyRevision, areaId|null, distanceM?, trace:string[], revision:int, decidedAt }
```

Invariant: if both `deliveryAssignment` and `branchRouting` exist, `branchRouting.branchId === deliveryAssignment.branchId`.

## Decision function (`routeOrder`, `packages/contracts/src/order-routing.ts`)

One pure function used by checkout, by the admin "Test an address" endpoint and by the tests.

1. `legacy` → administrators (no stamp is stored; legacy read rules continue).
2. `all` → owner is the default branch if eligible, else the first eligible by priority; every active branch can *see* it.
3. `nearest` and a pin exists → nearest eligible branch **that has a map location**.
4. `area` (also the second step for `nearest` without a pin or without located branches) → the branch that owns the
   order's resolved area, if eligible.
5. Default branch, if eligible. 6. Highest-priority eligible branch (ties by id). 7. Administrators (`branchId: null`).

Administrators see every order regardless, and always receive the staff alert. A non-legacy mode with at least one
eligible branch can never produce `branchId: null` (property-tested over every mode × availability × area × pin).

## Visibility and alerts

`branchOrderFilter` prefers the stamp: a branch sees orders whose `branchRouting.branchId` or
`deliveryAssignment.branchId` is its own. In **All branches** an enabled branch sees every order. Orders that predate
stamping keep exactly the previous legacy rules. `routingRecipients` (push) follows the stamp: owner + admins, or every
enabled branch in All mode. Status transitions use the same scope inside a transaction; a repeated transition is a no-op and an out-of-order one is
rejected, so two branches seeing the same order cannot both dispatch it.

## Reassignment

`PUT /api/orders/:id/branch` `{ branchId, expectedBranchId|null, reason }` (administrator only, server-side):
compare-and-set on the current owner (`IDEMPOTENCY_CONFLICT` if it changed), only open orders, target must be enabled
with an active login, zone orders still re-check the delivery fee and reservation as before. A retry that already took
effect is a no-op. Writes `branchRouting` (rule `manual`, revision +1), `assignmentHistory`, `order_routing_audit`,
`delivery_audit` and a staff-only outbox alert (never a customer email).

## Simplified model (owner request, same day)

The whole UAE is serviceable and no map boundary is needed, so the day-to-day setup is now only:

1. **Create a branch in one step**: name, store login, password, the areas it serves, and whether it starts receiving
   orders. Address, phone and a map pin are optional. Everything is editable later on the branch page (areas, receiving
   switch, details) and the login on its own card.
2. **Order routing** tab: mode, default branch, priorities, address tester.
3. **Free delivery inside a circle**: one centre point (a branch pin or custom coordinates) and a radius in km, stored in
   `delivery_controls/zones.freeRadius` (default off; older documents parse unchanged). A pin inside the circle pays no
   delivery fee; everyone else pays the existing emirate fee. It is applied in `applyZoneQuote`, the one function used by
   both the quote shown at checkout and order creation, so the total the customer sees is the total charged. It costs one
   small settings read and a distance calculation, and needs only the customer's pin (no pin = normal fee).
   A single circle was chosen over a circle per branch: a per-branch circle would need the routed branch at quote time.
4. **Map delivery zones (polygons)** are no longer needed for routing, fees or serviceability. The tools are kept but
   hidden behind "Show the advanced zone tools" (and shown automatically if zones already exist or are on). Existing zone
   data and behaviour are untouched; nothing was deleted. Branch creation no longer requires a location or a zone.

## Free-delivery range is Ras al-Khaimah only; legacy staff retired

- The circle (`freeRadius.emirate`, default Ras al-Khaimah) waives the fee only when the customer's emirate matches **and**
  the pin is inside the radius. A pin in Dubai that happens to be inside the circle (or no emirate) pays the normal fee.
  The waiver is recorded on the order totals (`deliveryWaiver {rule:'radius', distanceM}`) and is part of the quote hash.
- Only the administrator and branch logins remain. `POST /auth/signup` now accepts `role: 'admin'` only; the Users page
  already only offers "Add administrator".
- `scripts/migrations/retire-legacy-staff.ts` (`--plan` default, `--apply`, `--rollback`) soft-retires non-admin,
  non-branch accounts: sets `disabled`, revokes their sessions and push devices, and records what it did so rollback can
  restore exactly those accounts. Nothing is hard-deleted (order history keeps its actor references). **Not run against
  production**; run `--plan` first and review the list.
- Storefront: reverse geocoding now returns the canonical routable RAK area name where one matches, the checkout city
  field suggests the RAK areas, and the sheet shows the free-delivery hint.

## Delivery fees by place, and the order queue (same day, follow-up)

**Fee model.** `commerce_policies/checkout` keeps its emirate table and gains optional `areaFees: [{areaId, feeMinor,
freeAboveMinor?}]` (Ras al-Khaimah areas only, one rate per area, max 400). Older documents parse unchanged. `calculateQuote`
resolves the customer's typed city with the same alias resolver routing uses; a matching place rate replaces the emirate fee
(its threshold is inherited from the emirate when blank), anything unmatched keeps the emirate fee. The free-delivery
range is applied afterwards and still wins. The quote records `deliveryRate {source:'area', areaId}` and the order keeps it,
so staff can see why a customer paid what they paid. Nothing is hard-coded: emirates, thresholds, place rates and the minimum
order are all edited in **Branches & delivery → Delivery fees** (one save, version-checked, every change kept in
`commerce_policy_history`). "<Emirate> Emirate" alias rows are edited together with the plain name.
*Rollback:* remove `areaFees` (or save an empty list); old code ignores the field. Place rates are looked up by an exact
alias match, so a misspelt city pays the emirate fee rather than guessing.

**Order queue.** `GET /api/orders` accepts `q` (exact order number or customer mobile) and, for administrators only, `branch`;
both are AND-ed with the staff member's own scope so they can never widen access. New `GET /api/orders/counts` returns the open
stages (to confirm / pack / dispatch / out for delivery) and the address-review count within the caller's scope (bounded
`countDocuments`, five small queries). The admin Orders page shows those stages as tiles, a search box, a branch filter and
Cancelled/Refunded views. The order page starts with a progress bar, the customer's contact buttons (call, WhatsApp, map), the delivery
address and a plain explanation of the delivery fee; the manual status override is tucked behind "Administrator override".

## Decisions for the owner

1. **Outside-zone orders.** With map zones on, today a pin outside every polygon is refused. That conflicts with
   "customers can order from anywhere", but it also decides fees and what you can deliver. It is therefore an explicit
   switch, **off by default** (behaviour unchanged): *Accept orders from outside delivery zones*. When on, such orders
   (and orders with no pin) pay the storewide fee and are routed by the chosen mode.
2. **Staff without a branch.** Turning area/nearest routing on still requires every active non-admin staff account to
   belong to a branch (existing rule: otherwise they would lose all order access). The screen says so up front.
3. **Branches start paused.** A new branch has "Receives new orders" off until the owner switches it on (it needs a
   store login first). The routing screen shows each branch as Ready / Paused / No active login.
4. **Legacy orders.** Orders created before this release are not re-routed. The optional backfill only copies the owner
   of orders that already have a polygon assignment.

## Migration, rollout and rollback

- No required migration: every new field is optional with a safe default; behaviour is unchanged until an
  administrator chooses a mode and saves (a confirmation dialog states the effect).
- Optional, idempotent: `scripts/migrations/branch-routing.ts` (plan by default, `--apply`, `--rollback`). It stamps
  `rule:'zone'` only on orders that already have `deliveryAssignment.branchId` and no `branchRouting`; rollback removes
  only stamps carrying `backfilledAt`. **It has not been run against production.** Tested on disposable databases only.
- Deploy API and web together (the web gateway allow-lists the new fields and the preview route).
- Rollback of behaviour: set the mode to **Off** in Branches → Order routing (or `mode: 'legacy'`). New orders stop being
  stamped; stamped orders keep their owner.
- Rollback of code: **do not roll back the code while routed orders are open.** Old code ignores `branchRouting`, so a
  branch would stop seeing orders that were routed by *nearest*, *all branches*, the *default branch* or a manual
  reassignment (only orders matching the old read-time area rule stay visible). Administrators still see everything.
  Safe procedure: switch the mode to Off, let open orders drain (or reassign them), then roll back the code. Old code
  otherwise tolerates the new optional fields and reads `active`, which this release keeps in step with `mode`
  (`nearest` and `all` read as `active: false`).
- Alerts and push follow the stamp too (`staff_alerts.branchId`, push recipients); in All mode alerts are unscoped and the
  feed re-checks per-order visibility.
- Wholesale orders were already area-routed before this release and are stamped the same way.
- No index was added: staff order reads are already bounded by `createdAt` pagination. If order volume grows, add
  `{ 'branchRouting.branchId': 1, createdAt: -1 }`.

## Verification

- Unit (`tests/branch-routing.test.ts`): mode/active compatibility, area, nearest, all, legacy, paused branches,
  tie-breaks, determinism, exhaustive no-unrouted property, gateway permissions.
- Disposable-database integration (`tests/branch-routing-integration.test.ts`): stamp at checkout in every mode,
  replay keeps the stamp, policy edits never move old orders, visibility per branch/admin, push recipients,
  reassignment (authorization, stale owner, concurrency, paused or login-less target), outside-zone opt-in, zone
  stamp/assignment agreement, backfill idempotency and rollback. Existing branch, routing and zone suites still pass.
- Browser (running demo, synthetic data): created branches and logins, set mode/default/priorities/areas
  (taken areas disabled with owner shown), confirmation dialog, success toast, address tester, three real orders routed
  by area and default, reassignment from the order page with toast, branch login sees only its own orders,
  mobile (375px) layout checked.

## Not done / follow-ups

- Nearest mode uses straight-line distance, not road distance or opening hours.
- Areas are the existing fixed Ras Al Khaimah list; custom areas are out of scope.
- Free delivery needs the customer's pin. The delivery sheet now shows whether the dropped pin is inside the free range
  (`coverage.freeDelivery`), but only for customers whose emirate matches the circle's.
- Browser regression: `tests/e2e/branch-routing.spec.ts` (mode, default, free-delivery circle, address test, reassignment).
