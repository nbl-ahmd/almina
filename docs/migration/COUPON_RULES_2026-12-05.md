# Coupon rules, sign-in and admin editor (5 December 2026)

Branch `claude/coupon-improvements`. Not pushed or deployed. Builds on [STOREFRONT_COUPONS.md](STOREFRONT_COUPONS.md).

## Before this change

A code in `checkout_coupons` (document id = code) had an enable switch, fixed or percentage discount with cap, minimum
eligible spend, total usage limit, dates entered in UAE time, a scope (all, up to 200 products, or up to 50 sections by the
product's main place), title, description and offers-list switch. The server calculated in whole fils; checkout required an
accepted quote and idempotency key, counted the use in the order transaction and gave it back on cancellation or card
expiry. Admin writes needed the saved revision. Guests could preview, quote and order with a code. There was no
per-customer limit, no exclusions, no attempt limit and no change history. Wholesale and reward vouchers could not be
combined with a coupon.

## Decisions (owner, 5 December 2026)

| Question | Decision |
|---|---|
| Items already on offer | Existing coupons unchanged; new coupons skip them unless staff untick it |
| Category rules and "also listed in" | Every place counts; saved category coupons keep main-place matching until saved again |
| Uses per customer | New coupons default to 1; existing coupons unlimited |
| Coupon with reward voucher | Still one or the other |
| Guests | Cannot use coupons (requested change) |

## What changed

**Sign-in.** The commerce domain refuses a coupon without a customer identity (`COUPON_SIGN_IN_REQUIRED`, 401) in preview,
quote, checkout and card checkout, so no route can skip it. The preview refuses before any lookup. The identity comes from
the customer session cookie only. This affects: guests (cart and checkout keep the code and delivery details and offer
sign-in); the retained legacy `/api/order` routes, which have no customer session and so no longer accept codes; and the
offers list, which still shows to everyone and says sign-in is required. Guest orders without a code are unchanged.
Coupon orders now store `customerId` and `couponCustomerId`.
A retry of a placed order from a different signed-in account is refused (`IDEMPOTENCY_CONFLICT`); a retry after the
session ended still returns the order. Checkout fills the account's email over one typed as a guest. The cart stops
re-checking a code once it is refused as unavailable, used or rate limited, so basket edits do not use up attempts.

**Rules**, all optional with defaults that match earlier behaviour:

- `exclude`: products and main categories, sections, subcategories. Exclusions win and count every listed place.
- `excludeSaleItems`: skip products whose sale switch is on with a price below the regular price.
- `scope` of type `categories`: also `mainCategoryIds`, `subcategoryIds`, `allPlaces`. A main category is resolved from
  each section's current parent, so moving a section changes what the coupon covers.
- `perCustomerLimit`.

**Limits under concurrency.** The total limit stays a guarded update. The per-customer count is one document per code and
account (`coupon_customer_uses`, id `CODE:customerId`) incremented in the order transaction, which aborts past the limit.
It counts orders placed from this release; earlier orders have no customer and are not counted. Anyone can create another
account with another email address, so it is not a limit per person.

**Giving a use back** happens once per order (`couponReleased` on the order). Two earlier faults are fixed: repeating
"cancel" on a paid card order awaiting refund lowered the count each time, and that path released a use at all, against
the documented rule that paid card orders keep it. Counts already lowered by it are not corrected.

**Code guessing.** After 10 unavailable codes in 15 minutes an account gets `RATE_LIMITED` for coupons until the window
ends (`customer_auth_limits`, existing expiry index). Unknown, disabled, expired and used-up codes give the same answer.
"Not applicable", "minimum spend" and "already used" do reveal that a code exists; they are only shown to signed-in
customers within this limit, because a shopper needs the reason. The window is fixed, so up to 20 guesses can straddle it.

**Edited orders.** No path edits order lines or amounts (staff only change status), so a placed order's coupon
allocation never changes.

**History.** Every save writes `coupon_audit` (code, staff id, action, before, after, time) in the same transaction. There is
no screen for it. Order snapshots are never rewritten by coupon edits.

**Admin.** Searchable category tree and product search for both included and excluded lists, offer-item switch,
per-customer limit, field errors, plain-language summary, duplicate, and a finder over loaded codes. New admin read
`GET /api/v1/admin/growth/category-tree`. Amounts are converted to fils from text, without floating point.

Not changed: quote and order total shape, VAT allocation, rounding, delivery, wholesale, rewards, product, category and
order identifiers. No dependency, setting, index, migration or backfill. Two collections are created on first write.

## Follow-up on the same branch (selection, offers sheet, cookie row)

The category picker became a collapsible tree with select all and leave-out (stored as the existing `exclude` ids; no
contract change). Offer cards in the cart were redrawn. The footer cookie panel spans the footer and, where the
first-visit popup already asks, shows one line with a Cookie settings button; the control stays because consent must be
withdrawable. The optional search reports switch appears when that panel is open. No consent wording, storage or
reporting behaviour changed.

## Deleting a coupon

Staff can delete a coupon after confirming. It is not removed from `checkout_coupons`: it gets `deletedAt`, is switched off
and unlisted, disappears from the admin list, and a `delete` entry is written to `coupon_audit`. Its code cannot be used
again, so old orders and use counts never attach to a new coupon. There is no restore screen. New admin write
`POST /api/v1/admin/growth/coupon-delete` with the code and current revision. Before rolling the API back, remove nothing:
deleted rows are already off, but the old admin list rejects the `deletedAt` field, so unset it with the other new fields
(the old list will then show them as disabled coupons).

## Release

Merging deploys API (Render) and website (Vercel) separately; release at a quiet time and do not edit coupons until both
are live.

- API first: the old website does not send the session with the cart preview, so it shows the generic "could not check"
  message (card and cash checkout still send the session). The old admin cannot save coupons, and the old offers list
  hides itself if a listed coupon has exclusions or skips offer items.
- Website first: the new admin cannot load the coupon list or category tree from the old API.

Afterwards check a signed-in cart preview.

## Rollback

**Disable every coupon saved or created after this release before rolling back.** The old API ignores exclusions, the offer
switch, per-customer limits and sign-in, and reads a new category scope as invalid and therefore as *all products*. The old
admin list also rejects rows with the new fields: back up `checkout_coupons`, then unset `exclude`, `excludeSaleItems`,
`perCustomerLimit` and the new `scope` fields from affected rows, following
[these steps](STOREFRONT_HOMEPAGE_BUILDER_2026-11-25.md#rolling-back-the-api). The new collections and order fields can stay.

## Not verified

Any deployed environment; live Google sign-in round trip with a held coupon (email sign-in was exercised with synthetic
data); the "already used" message in a browser (covered by the integration test only); Arabic wording by a native speaker; how many live coupons exist and which are scoped.
