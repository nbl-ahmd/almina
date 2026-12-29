# Offer opt-ins and basket reminders (2026-12-29)

## Why opt-ins were low

- **Placement.** The email and WhatsApp boxes were the last thing in the payment step, under payment, delivery instructions, coupon and voucher. On a
  phone the fixed "Place order" bar sits over that area. PostHog (consenting visitors only, 30 days to 29 Dec) shows 23 people started checkout and
  8 reached the payment step, so about two thirds of checkout starters never saw the boxes.
- **Weight.** Two 20px checkboxes with 12px help text read as small print, not as an offer.
- **Wording.** "WhatsApp me price drops and offers" did not name Al Mina Pharmacy. WhatsApp's opt-in rules ask that the opt-in names the business and
  the channel.
- Measured since the event started on 27 Dec: 4 checkout answers (WhatsApp 1, email 0) and 1 sign-up answer (0, 0). The sample is too small to judge
  the rate yet; compare `offers_choice` by `offers_place` after this change.

## Decision: keep boxes unticked, make them visible and specific

Pre-ticked marketing boxes are not used:

- The UAE Personal Data Protection Law (Federal Decree-Law 45 of 2021, Article 6) requires consent that is clear, unambiguous and provable, and easy
  to withdraw. A box the shopper never touched does not show a choice of theirs. Article 17 gives the right to object to direct marketing.
- Direct marketing by email and SMS needs prior opt-in consent in the UAE, with no existing-customer exception under the PDPL; the Consumer
  Protection Law also requires prior consent to use consumer data for marketing.
- Cabinet Resolution 56 of 2024 (telemarketing) covers marketing text messages and marketing messages through social media applications.
- WhatsApp Business: the opt-in must state the business name and that the person agrees to WhatsApp messages from it; separate opt-ins per
  message type are recommended; people need a clear way to stop.
- Our own Privacy Notice already says the optional consent "is never pre-selected".

Unticking a required terms box is not used either: the terms are accepted by clickwrap ("By continuing, you agree…") and a required box adds a
step without raising offer opt-ins.

What changed:

- `OfferChoices` (`apps/web/src/components/offer-choices.tsx`): one large tappable row per channel, WhatsApp first, each naming Al Mina Pharmacy
  and its channel. Rows start empty and turn green when chosen.
- Checkout: the rows sit straight under the contact details, which every shopper passes, instead of at the end of payment.
- Sign-up and after-order use the same rows.
- `marketingConsentVersion` is `marketing-2026-12-29`, so the ledger shows the new wording.

## Basket reminders

- WhatsApp: Meta classes an abandoned-cart message as a **marketing** template, even when the user asked for it. It needs a WhatsApp marketing
  opt-in, an approved marketing template and is charged per message. It cannot be sent as a utility (service) message.
- Email: under the PDPL a basket email is direct marketing and needs prior consent. Two lawful routes now exist:
  1. **Requested** (existing): a signed-in shopper ticks "Email this reminder…" on the cart page.
  2. **Automatic** (new): a signed-in shopper who already chose offer emails gets one basket email after `cartDelayHours` (default 24) if the basket
     has general products and no order followed. At most one a week. Medicines are never included. Unsubscribing from it also withdraws offer
     emails and is logged as `email-unsubscribe`. The email opt-in copy and the Privacy Notice now say this.
- Guests' baskets live only on their device, so guests get no automatic reminder.

To switch on (staff, not code): admin Website & growth > Retention: tick "Enable requested reminders" and "Saved-basket emails", then save. The server needs `GROWTH_EMAIL_ENABLED=true` and a
ready email provider. With Resend, check the wording of the hosted template `almina-cart-v1`: it now also serves automatic reminders, so it should
not say "you requested".

## Not built here

- WhatsApp basket reminders: need a Meta-approved marketing template and the shopper's WhatsApp offer opt-in; sending would reuse the WhatsApp
  outbound queue. Cost is per delivered marketing message.
- Push basket reminders: the device push service exists for staff and order updates; a shopper-facing prompt would need its own opt-in screen.
- Saving guest baskets on the server: needs a new collection and a retention rule for personal data; not started.
