# Google review requests after dispatch (2026-12-07)

The day after an order is dispatched, the customer gets one email asking for a Google review of the branch that sent it.

## Decisions

| Question | Decision | Why |
| --- | --- | --- |
| Who is asked? | **Every retail order** dispatched after the switch was turned on. | Owner decision (7 December 2026). Google forbids asking only satisfied customers. |
| When? | **24 hours after dispatch.** Requests not sent within 3 days of dispatch expire. | Most Ras Al Khaimah deliveries arrive the same day. The order has no `delivered` status, so dispatch is the last reliable event. |
| Channel | **Email now. WhatsApp is a follow-up.** | Owner chose email and WhatsApp. WhatsApp needs a Meta-approved template with a body parameter (today's sender only supports image-header templates), and the guest WhatsApp opt-ins arrive with PR #179. Meta classes a review request as marketing, so WhatsApp will go only to recorded opt-ins. |
| Which review page? | The **dispatching branch's** link (the same rule as the VAT receipt: the dispatcher's branch, then the routed branch). If the branch has no link, the pharmacy-wide link in Growth → Pharmacy details is used. If there is neither, the customer is not asked. | The four branches have separate Google profiles, three of them under other names. |
| Wording | Neutral. No discount, points, voucher or star picker, and no "were you happy?" step before the link. The email names the Google listing when it differs ("which Google lists as Prime Care Pharmacy"). A line after the button invites problems to be sent by reply. | Google's review policy (no incentives, no review gating). The listing name avoids confusion when a branch trades under another name. |

## Not asked

- Wholesale orders, and orders that are cancelled or refunded by the time of sending.
- Online card orders that are unpaid, in test mode or being refunded (the same rule as the staff order email).
- Orders dispatched before the switch was turned on. Turning it on never emails a backlog.
- Addresses that used the stop link, unsubscribed from offers, bounced or complained. These are checked before sending, so they are recorded as `skipped`, not as failed sends.
- Anyone already asked in the last 90 days.

## How it works

- **No change to the order transition.** The worker reads dispatched orders, using the existing `commerce_order_status` index, and queues one `review_requests` row per order (`_id` = the order `_id`, so it can be queued only once).
- Row states:
  - `waiting`: queued until due;
  - `processing`: leased by the worker;
  - `sending`: the send is in progress;
  - `sent`: the email went out;
  - `skipped`: not asked, with the `reason`;
  - `expired`: not sent within 3 days of dispatch;
  - `uncertain`: the send's outcome is unknown. It is **never retried automatically**, so nobody gets two emails.
- If the daily email budget is used up, the row waits an hour and tries again.
- The worker is event-driven, like the reminder worker. A write to `orders` or `review_requests` wakes it, and so does the next due time. It holds no timer while idle. The standalone API (`apps/api/src/server.ts`), which has no local write signal, also sweeps every 15 minutes.
- **Email:** the kind is `review-request`, sent through Resend as offers-class mail. It uses the offers sender and the marketing budget shared with reminders (20 a day, 500 a month), and has a List-Unsubscribe one-click header. The content is rendered in code (`reviewRequestEmail`), so no hosted Resend template is needed.
- **Stop link:** `/unsubscribe?for=reviews&token=…` and the one-click `POST /api/v1/email/unsubscribe/:token` both record the address in `review_request_optouts`, keyed by email hash.

## Admin

Admin → Branches → each branch → **Google review requests**:

- the branch's review link: the "Ask for reviews" link from Google Business Profile, a `https://g.page/…` or `https://search.google.com/local/writereview?…` URL (Maps `?cid=` links are refused);
- the name Google shows for the branch, if it differs;
- the on/off switch for all branches. Turning it on stamps the start time on the server.

The setting is stored in `growth_settings` (`_id: 'review-requests'`) and is revisioned: a stale save gets `409`. Only administrators can use `GET` and `PUT /api/v1/admin/review-requests`.

## Deploy and setup

1. Deploy the **API** first. It adds the worker, the routes, the indexes and the opt-out handling.
2. Deploy the **web**. It adds the admin card and the stop-page wording.
3. Check the email settings on the API. The worker starts only when `GROWTH_EMAIL_ENABLED=true` and `EMAIL_PROVIDER=resend`, and it sends only when the offers-class settings are complete:
   - `RESEND_MARKETING_API_KEY`;
   - `EMAIL_MARKETING_DOMAIN`;
   - `EMAIL_PUBLIC_API_ORIGIN`;
   - `EMAIL_REPLY_TO`.

   The admin card warns when they aren't complete.
4. For each branch, paste its "Ask for reviews" link and, where different, its Google name. Then turn the switch on.

## Rollback

Turn the switch off in Admin. That stops new requests at once; anything already queued is not sent. Or revert both deploys. `review_requests`, `review_request_optouts`, their indexes and the settings document are additive, and can stay.

## Tests

- `tests/review-requests-integration.test.ts` covers:
  - settings validation and revisions, and the start time;
  - queueing only after switch-on, then a one-day wait;
  - the per-branch link and the pharmacy fallback;
  - each skip reason, and one send per order;
  - the stop link;
  - uncertain sends never resent;
  - waiting on a full email budget;
  - expiry, and switching off.
- `tests/commerce-integration.test.ts`: the settings routes are admin-only (`403` for branch staff, `401` signed out, `200` for an administrator).
- `tests/resend-integration.test.ts`: the one-click stop for a review token.
- `tests/resend-provider.test.ts`: the sender, the rendered content and the List-Unsubscribe header.
- `tests/order-email-html.test.ts`: the email copy (escaped, neutral, links in both versions).
- `tests/e2e/review-requests.spec.ts`: the admin card, from saving the link and switch through reload, at 360–1280 px.
- `tests/e2e/review-stop.spec.ts`: the stop page.

## Follow-ups

- **WhatsApp:** once PR #179 is merged and a Meta template is approved, send the same request to recorded WhatsApp opt-ins only, checking `whatsappWithdrawn` at send time.
- Arabic email copy. The stop page is translated; the email is in English, like the other order emails.
