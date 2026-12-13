# Merchant Center: in-store (local) inventory — 2026-12-13

Products sent through the Merchant API were "Limited" because the data source has the Free local listings
destination on but no in-store inventory was ever sent ("Missing local inventory data").

## What the sync now does
When `GOOGLE_MERCHANT_STORE_CODE` is set (the Business Profile shop code, shown in Business Profile Manager),
each product the sync uploads also gets a local inventory record for that shop through
`inventories/v1/.../localInventories:insert`: the same price, sale price and in-stock/out-of-stock state as the online listing.
Unset = nothing local is sent and behaviour is unchanged.

- Google refuses local inventory for a product it has not processed yet. That failure never blocks the online listing;
  the run reports `localFailed` and the worker retries in 5 minutes (only the in-store part).
- Unchanged items are not resent (`localHash` kept on `merchant_products`); items re-uploaded in the daily refresh are.
- Changing or setting the shop code forces a run at the next start-up.
- Rollback: unset `GOOGLE_MERCHANT_STORE_CODE`. Records already at Google stay until the product is withdrawn.

## Not covered
- Crawled (autofeed) products: their offer IDs are Google's, so no local inventory is sent for them.
- Merchant Center → Free local listings → "Your product page experience" must be completed by the owner.
- Google can take up to about 30 minutes to show a new local inventory record.
