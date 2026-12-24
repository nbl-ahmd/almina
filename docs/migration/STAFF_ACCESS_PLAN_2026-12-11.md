# Staff access, roles and activity records

Status: first stage built (this change). Later stages wait for decisions marked **Decision**.

## What exists today

- Two kinds of staff account: `admin` (office/owner) and `user` (pharmacy). Branch store accounts are shared per store and show as "Store account".
- Nothing ties a catalogue or order change to a person, except order status steps (`statusHistory`), which were never shown.
- The owner and the office staff can use the same kind of admin account, so any administrator can add or deactivate any other, owner included.

## Built in this stage

1. **Staff activity record** (`staff_activity`): every staff change on the API (any POST/PUT/PATCH/DELETE with a staff session) is written after the response, with who, what, when, the record it touched, and for products the before/after of price, offer price, stock, visibility, name and category. Passwords and secrets are never stored; other fields are recorded by name only. A failed write never fails the change (a warning is logged). Kept two years, then removed by the database. Customers, visitors and webhooks are never recorded.
2. **Owner level**: `OWNER_STAFF_IDS` on the API names the owners by account identifier. Until set, nothing changes. Once set: only owners can open Staff activity, add or deactivate staff accounts, or reassign branches; other administrators lose the Team & access page.
3. **Staff activity page** (owners only): per-person counts and a filterable list. Administrators see setup steps while no owner is named.
4. **Order history**: each order now shows each step and who took it.

Not claimed: tamper-proof. The database login can still alter the collection; the record has no edit or delete route.

## Decisions for the owner

- **Pharmacists (decided).** Pharmacists move between branches and shifts, so branch logins stay. The pharmacist's name is typed at dispatch next to the bill number (required for store logins, optional for administrators) and saved on the order and its history step.
- **Owner and office staff (decided: separate).** Today one admin login is shared by the owner and the office staff. Before naming an owner: (1) in Team & access add an administrator account for the office staff, (2) move the office staff onto it, (3) change the password of the old shared login (owner only knows it afterwards), (4) then set `OWNER_STAFF_IDS` to that old account's identifier. Setting it earlier makes everyone on the shared login an owner. The owner keeps everything they use today (products, offers, orders, insights).
- **Sign-in strength (next stage).** Recommendation: named accounts plus authenticator-app codes for owners and office administrators; passkeys later. Google sign-in only with a business Google Workspace. Email codes are the weakest option. Not changed in the midnight window.
- **Module split (decided: owner-only list approved).** Once owners are named, owner-only: Team & access, branches and delivery (fees, zones, routing, store logins), store settings and tax issuers, operations, WhatsApp, marketing, order costs and growth figures, activity. Office administrators keep dashboard, products, categories, banners, orders, website content, coupons, search and product recovery. Enforced in the web gateway and, for order costs and growth figures, in the API. Before it was:  Candidates for owner-only: team accounts, branches/delivery fees, order costs and growth figures, store settings/operations, marketing and WhatsApp broadcasts, activity. Office staff keep catalogue, categories, banners, stock and orders. Enforced with the same owner check once the list is approved.
- **Visibility.** Staff see who handled an order; only owners see the full log and counts. Tell staff in writing that actions are recorded.

## Setting the owner

Sign in as the owner, open Staff activity, copy the identifier, set `OWNER_STAFF_IDS` on the Render API service, redeploy. Keep at least two owners if possible. Removing the variable returns to today's behaviour.

## Rollback

Unset `OWNER_STAFF_IDS`. The `staff_activity` collection is additive and can stay or be dropped by the owner later.

## Daily counts (2026-12-24)

Two owner-only reads, `GET /api/v1/admin/activity/summary` and `/entries`, take `from` and `to` as whole UAE days (at most 90). The earlier
`/admin/activity` read is unchanged, and the website falls back to it while the API does not serve the new ones.

- Rows are classified by method and route when read (`modules/audit/kinds.ts`), never by their stored label, so old rows count the same way.
- **Added** is `POST /products`. **Edited** is a details save or a bulk edit. Photos, shown or hidden, and removed are separate. Each counts
  different products; saves are shown next to them. File imports are separate from products added one by one.
- Upload signing, previews, import checks and dry runs are not work. Sign-ins and refused attempts are listed but not counted as work.
- New rows also hold `targetId` for a created product, `targetIds` or `items` for bulk changes, `artwork`, `dryRun` and `changed` (names of
  changed fields, never their text). Every field is optional. No request or response body is stored.
- The existing `{at}` and `{actorId, at}` indexes serve both reads (checked with `explain` in `staff-activity-integration.test.ts`).

Limits of older records, which the page states where they apply:

- Recording began with the first row, around 11 December 2026. Earlier days show "no records", not zero work.
- Before this release an added product was recorded without its identifier. It counts as added, but cannot be named or linked.
- Before this release bulk changes and imports did not record how many products they touched, so product totals say "at least".
- Older edits list tracked before and after values only, and older artwork uploads may not say what they were for.
- Only requests that reached the API are recorded. The website stops most forbidden requests first, and failed form checks are not recorded.
- Store accounts are shared logins, so their numbers belong to the branch.

To check it locally: `OWNER_STAFF_IDS=<demo-admin id> npm run dev:demo`.

Rollback: revert the release. The extra fields can stay; the earlier code ignores them.
