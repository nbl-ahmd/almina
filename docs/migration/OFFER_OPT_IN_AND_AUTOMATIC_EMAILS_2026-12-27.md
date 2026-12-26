# Offer opt-in and automatic emails (2026-12-27)

## Opt-in

- Offer boxes stay unticked everywhere. A pre-ticked or hidden box is not a clear, provable choice, and unwanted WhatsApp messages get the number limited.
- Wording leads with the benefit (price drops, coupon codes). `marketingConsentVersion` is `marketing-2026-12-27`.
- Signed-in customers who have not agreed to a channel are asked once more on the order confirmation screen, with an equal "No, thanks".
- `offers_choice` records yes or no per channel and screen (`signup`, `checkout`, `order`), without identity.

## Automatic emails

Admin > Email marketing > Automatic emails. Both are off until an administrator picks a saved template.

- Welcome: once per address, about an hour after a customer allows offer emails. Customers who agreed before it was switched on are not written to.
- We miss you: once per last order, after 30 to 365 days (default 60) without an order.
- Only `customers.marketingEmail: true`. Each waits a week after any other campaign email to that address (campaigns sent by hand and requested reminders are not held back), 20 queued per run, every 6 hours. The campaign worker rechecks permission and unsubscribes before each send.
- Guests who agree at checkout join the Contacts list, not `customers`, so they get campaigns but not these emails.
- `POST /customer/preferences` accepts either channel alone; a channel left out is not touched.
- Nothing is queued unless `MARKETING_EMAIL_ENABLED` and a sender are configured. `MARKETING_TEST_RECIPIENTS` lists the addresses allowed for test sends.

Stored in `growth_settings` (`marketing-automations`); no migration or new index.
