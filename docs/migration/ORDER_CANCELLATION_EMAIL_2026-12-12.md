# Order cancellation e-mail (2026-12-12)

Before: cancelling an order sent the customer nothing and recorded no reason.

Now:
- The admin "Cancel order" button asks why (out of stock, could not reach the customer, customer asked, cannot deliver, other) and an optional note (80 characters).
- `PUT /orders/cancel/:id` and `statusInputSchema` accept optional `cancelReason` and `cancelNote`. They are refused on any other status change. Callers that send neither still work.
- The reason is stored on the order as `cancellation: { at, actorId, reason?, note? }` (additive; old orders have none).
- Cancelling queues one `cancellation` job (`cancellation:<orderId>`, idempotent) in `order_outbox`, in the same transaction, for schema version 2 orders. The existing customer-update worker sends it with provider event id `<orderId>:cancelled`. A repeated cancel queues nothing more.
- The e-mail states the reason in plain words, shows the note (escaped), lists the items, and never promises a refund: cash orders are told nothing is owed; online payments are told to reply for refund help.
- The job is dropped if the order is no longer cancelled when it is sent.

## Safeguards added with it
- **Only an administrator cancels.** Pharmacists and office staff can file a request (`cancellationRequest`, state `pending`); it holds the order (no confirm, pack or dispatch) until an administrator approves it by cancelling, or declines it (`PUT /orders/decline-cancel/:id`). A request changes no stock, payment or customer message.
- **A reason and a name are required.** Every cancellation needs a reason. Every step (confirm, pack, dispatch, cancel request, quantity change) carries `handledBy`: a shared branch login must type it, a personal account is recorded under its own name when it is left out. It is kept in `statusHistory` and on the cancellation.
- **Card payments are refunded.** An administrator's cancel of a verified live Stripe payment requests the full refund first. The order becomes cancelled only after Stripe confirms the refund; that is when stock returns and the customer is told ("your card payment has been refunded").
- **Admin cancel needs the order number typed**, and the admin status override no longer offers "cancelled".

Not changed: Stripe expiry cancellations and other system cancellations do not e-mail the customer. Live card orders still cannot be cancelled from the admin until the refund flow is enabled.

Rollback: revert the commit. Stored `cancellation` fields are ignored by older code; an older worker would treat any still-pending `cancellation` job as a confirmation and send "order received", so let the queue drain (or mark those jobs `cancelled`) before rolling back.
