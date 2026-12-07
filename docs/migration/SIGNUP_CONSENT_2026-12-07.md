# Sign-up consent: terms, email and WhatsApp opt-ins (2026-12-07)

## Decisions

| Question | Decision | Why |
| --- | --- | --- |
| Terms acceptance | **Clickwrap statement** beside every continue button on sign-in ("By continuing, you agree to our Terms of Service and confirm you have read our Privacy Notice"), no checkbox | A required box that is already ticked records no action by the shopper, so it proves nothing. A clickwrap statement next to the button the shopper presses is the standard large retailers use (Amazon, noon, Talabat) and is enforceable. It also works with the Google button, which a checkbox cannot reliably block. |
| Email and WhatsApp offers | **Two separate boxes, both unticked** | UAE PDPL (Federal Decree-Law 45/2021) treats marketing as processing that needs clear, specific consent. TDRA rules require opt-in for promotional messages. Meta's WhatsApp Business policy requires opt-in before any marketing template is sent, and names the channel and the business. A pre-ticked box fails all three. Copy that states the benefit gets more opt-ins than default ticks do, and the list stays clean. |
| WhatsApp number | **The mobile on the same form; no second field** | Most UAE mobiles are on WhatsApp. A second number field adds friction and errors. The opt-in label shows the exact number it will use. |
| Number changes | **Changing the mobile turns WhatsApp offers off** | Consent belongs to the number that agreed. The new number has agreed to nothing. |
| Order updates | **Always sent; no toggle** | These are transactional messages, not marketing. No WhatsApp order-alert toggle was added, because no WhatsApp order alert depends on one today. |

## Where it appears

- **Sign-in** (`components/customer-sign-in.tsx`): the clickwrap statement appears on the email step and the code step, and when only Google is available.
- **First-time details form** (`components/customer-contact.tsx`, shown once after first sign-in, before checkout): name, mobile, then "Offers and updates (optional)" with both boxes unticked. Choices are saved after the mobile, so WhatsApp consent binds to it. If that save fails, both channels stay off (the safe default), and the shopper is not blocked.
- **Account → Your communication preferences** (`components/customer-account.tsx`): both toggles, with the email address and number each one applies to. Toggles update optimistically and roll back if the save fails.
- **Privacy notice**: describes the two channels, the number binding, how to withdraw consent, and the consent records kept. Last updated 2026-12-07.
- **Copy** (English and Arabic): `lib/account/consent-copy.ts`.

## Data (additive; no migration needed)

`customers` gains these fields. Old documents without them read as "not consented" or "terms not yet stamped".

- `termsVersion`, `termsAcceptedAt`: stamped by the server on sign-in when the stored version is not `customerTermsVersion` (`packages/contracts/src/consent.ts`). The browser never supplies the version.
- `marketingEmailUpdatedAt`, `marketingWhatsappUpdatedAt`: set per channel, and only when that channel changes.
- `marketingWhatsappMobile`: WhatsApp digits without `+` (for example `971501234567`), set when WhatsApp consent is given.
- `consentVersion` is now `marketingConsentVersion` (was `growth-v1`). `consentUpdatedAt` is kept.

`customer_consents` is a new append-only ledger: `{ customerId, subject: terms|email|whatsapp, granted, source, version, at, address? }`. The sources are:

- `signin`: terms stamp.
- `signup`: the first choice, made within 24 hours of account creation.
- `account`: a change in account settings.
- `email-unsubscribe`: the unsubscribe link in an email.
- `whatsapp-reply`: a stop button in a WhatsApp offer.
- `mobile-changed`: the account's mobile changed.

`email_suppressions` changes:

- Unsubscribes now also set `unsubscribedAt`.
- Resend complaint and suppression events now also set `complaint: true`.
- A shopper who re-opts in from their account lifts only their own unsubscribe. The suppression row is deleted only when it has `unsubscribedAt` and no `hardBounce` and no `complaint`.
- Suppressions written before this change have no `unsubscribedAt`, so they stay blocked. This is deliberate: we cannot tell an old unsubscribe from an old complaint.

## Lists

- **Email**: shoppers who opt in join the existing "Customers" audience (`marketingEmail: true`) automatically. Suppressions are still checked at send time.
- **Send-time block**: a WhatsApp promotion (template) to a number whose latest ledger decision is a withdrawal is refused with 403. This covers settings, a stop reply and a number change, whatever list the number came from.
- **WhatsApp**: Admin → Marketing → Contacts → **Download WhatsApp opt-ins (CSV)**. This lists only consented numbers, and always the number that agreed. It is administrators only, and the CSV cells are guarded against formula injection. A "stop promotions" quick-reply on the WhatsApp webhook withdraws consent for every account on that number.

## Compatibility and deploy order

No request schema changed: `verify`, `google`, `profile` and `preferences` accept the same bodies, and `/customers/me` returns the same fields. Nothing breaks in either order, but **deploy the web first, then the API**:

- **API first:** the server would stamp terms and write `signin` ledger entries for shoppers still on the old web, which never showed the statement. That is false evidence.
- **Web first:** the worst case is a few WhatsApp opt-ins during the gap that are saved without a bound number or a ledger entry. They stay out of the export, which is safe.

## Indexes

Apply them with the existing index plan (`apps/api/src/database/indexes.ts`, through `scripts/migrations/api-indexes.ts`). Both are additive and idempotent.

- `customers.customer_whatsapp_consent`: partial on `marketingWhatsappMobile`.
- `customer_consents`: `consent_owner` (`customerId, at`) and `consent_whatsapp_address` (`address, at`, partial on `subject: 'whatsapp'`).

## Known risks / follow-ups

- **Pre-existing risk:** a first inbound WhatsApp message with no button defaults `conversations.promotionStatus` to `'true'`. That inbox flag is not consent. The new WhatsApp list ignores it, but the legacy bulk sender's opt-out check still uses it.
- **Not built yet:** guest checkout has no opt-in, and most orders are guest orders. Adding the same unticked boxes there, tied to the order's email and mobile, would grow both lists the most. That work needs a contract change, deployed API-first.
- Shoppers who signed up before this change have no terms stamp until their next sign-in. That is expected.
- Any WhatsApp quick-reply other than `true` or `Yes` counts as a withdrawal, matching the legacy sender. If a template ever has a button such as "Shop now", tapping it withdraws consent. Keep promotional templates to a single stop button, or extend the stop-reply rule.
- If a shopper ticks nothing at sign-up and changes a setting within 24 hours, the ledger labels that change `signup`. This only affects the label.
- Unsubscribes set `unsubscribedAt` only on a row that was not already blocked. An older complaint row therefore never becomes liftable.

## Tests

- `tests/consent.test.ts`: number normalisation.
- `tests/consent-integration.test.ts`:
  - terms stamping and re-stamping;
  - the old `verify` body;
  - the ledger, and that unchanged saves write no entries;
  - WhatsApp needs a mobile, and keeps consent when the same number is written in another format;
  - a new number revokes WhatsApp consent;
  - a stop reply withdraws consent;
  - re-opt-in after unsubscribe, while bounces and complaints (including old unflagged complaints) stay blocked;
  - promotions to withdrawn numbers are refused, and resume after a fresh opt-in.
- `tests/e2e/marketing.spec.ts`: the WhatsApp export is admin-only, read-only, and takes no query.
- `tests/operations-integration.test.ts`: the signed webhook stop button withdraws customer consent.
- `tests/e2e/customer-account.spec.ts`:
  - the clickwrap links;
  - both boxes start unticked;
  - the WhatsApp label names the number;
  - choices persist through the real gateway, and toggles survive a reload.
