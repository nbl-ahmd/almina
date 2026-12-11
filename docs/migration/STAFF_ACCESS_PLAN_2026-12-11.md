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
