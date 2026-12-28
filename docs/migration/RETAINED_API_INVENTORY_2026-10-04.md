# Retained API ownership and retirement inventory

Inspected at master `d912a269`, 2026-10-04. Every mounted route is independently governed by the default-deny server boundary. GET/HEAD media and webhook paths may perform provider reads/signed-event writes. This first extraction moves store behavior behind retained URLs.

Current ownership reviewed on 2026-10-05 after #41 and the consent telemetry candidate. All retained domain/provider/session/read operations below have maintained owners and local regression evidence; the CommonJS adapters preserve production URL, upload, cookie, realtime and notification contracts. [Local verification and owner hosting handoff](LOCAL_VERIFICATION_2026-10-05.md) supersedes the original baseline. No live field/media contraction occurred. The additional anonymous POST `/api/v1/commerce-events` uses maintained bounded validation/metrics (feature disabled by default); Next `/api/commerce-events` is a fixed-origin, consent/privacy-aware gateway. Readiness/drain ownership is maintained in operations/lifecycle.ts and database/persistent.ts.

The temporary `/api/image-review` routes were retired on 29 November 2026 (see [Vercel efficiency](VERCEL_EFFICIENCY_2026-11-29.md)).

| Method | Retained URL | Boundary | Current owner/effects |
| --- | --- | --- | --- |
| GET | /api/catalog-export/state | public | maintained catalog/export.ts; store/policy availability context, no customer data |
| GET | /api/catalog-export/products | public | maintained catalog/export.ts; bounded cursor page of channel-approved public products and visible categories |
| GET | /api/catalog-import/template | admin | maintained catalog/import.ts; prepared CSV headers |
| POST | /api/catalog-import/preview | admin | actor-bound source mapping, VAT/category/family validation and bounded change report; no product writes |
| POST | /api/catalog-import/commit | admin | maintained transactional draft importer, stable source IDs and stock ledger, at most 100 rows per call |
| POST | /api/catalog-import/report | admin | actor-bound paginated change report, 500 rows per call |
| POST | /api/catalog-import/rollback | admin | checksum-protected rollback of unchanged drafts; archives new drafts, preserves journal and inventory audits |
| GET | /api/products/catalogue | staff | maintained catalog/admin-catalogue.ts; bounded admin product page with view/filter counts and exact code lookup; read-only (2026-11-25) |
| GET | /api/products/queue | admin | maintained catalog/admin-catalogue.ts; previous/next product inside the same fixed list filters; read-only (2026-11-25) |
| GET | /api/products/pharmacy/list | staff | maintained catalog/pharmacy.ts; pharmacy logins only (others 403 in the service); stock and on/off, no prices; read-only (2026-12-28) |
| POST | /api/products/pharmacy/availability | staff | maintained catalog/pharmacy.ts; pharmacy logins only; explicit on/off for one product, idempotent, audited; never writes stock or price (2026-12-28) |
| POST | /api/products/type | admin | maintained media/metadata.ts; confirmed product type for at most 50 products without one; never overwrites; prescription also hides; audit rows (2026-11-25) |
| GET | /api/products/quality | admin | maintained catalog/quality.ts; catalogue completeness, Google feed readiness, identifier health, unreadable live products; bounded read-only (2026-11-26) |
| GET | /api/products/enrichment | admin | maintained catalog/quality.ts; incomplete products ranked by 90-day order units, stock and visibility; fixed query, paged, read-only (2026-11-26) |
| GET | /api/products/enrichment/export | admin | maintained catalog/quality.ts; the same list as CSV, up to 2,000 rows, formula-safe cells; read-only (2026-11-26) |
| POST | /api/products/enrichment/preview | admin | maintained catalog/enrichment-import.ts; parses an enrichment CSV (≤1 MB, ≤4,000 rows) and lists changes; writes nothing (2026-11-26) |
| POST | /api/products/enrichment/apply | admin | maintained catalog/enrichment-import.ts; confirmed content fields only, re-validated, stale rows skipped, never publishes; audit rows (2026-11-26) |
| POST | /api/products/gtin-from-barcode | admin | maintained catalog/quality.ts; confirmed, ≤100 products; fills an empty GTIN from a valid, unique trade-GTIN barcode; audit rows (2026-11-26) |
| POST | /api/products/visibility | admin | maintained media/metadata.ts; idempotent live/hidden for at most 50 products with per-product refusals and audit rows (2026-11-25) |
| GET | /api/orders/notifications | staff | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| POST | /api/orders/notifications/read | staff | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| GET | /api/orders/notifications/preferences | staff | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| PUT | /api/orders/notifications/preferences | staff | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| POST | /api/orders/notifications/test | staff | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| GET | /api/orders/notifications/rules | admin | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| PUT | /api/orders/notifications/rules | admin | maintained notifications/center.ts; scoped persistent staff alerts, personal reads/preferences, rate-limited device test, administrator stock rules |
| GET | /api/operations | admin | Maintained process metrics and bounded read-only integrity/queue snapshot |
| GET | /api/recovery/template | admin | maintained recovery/csv.ts; no provider effects |
| POST | /api/media/products/:id | admin | Maintained signed Cloudinary upload/reference ledger; bounded authenticated adapter |
| POST | /api/media/products/:id/sign | admin | Signs per-photo Cloudinary tickets (fixed public id, WebP only, no overwrite); no image bytes reach the API |
| POST | /api/media/products/:id/commit | admin | Confirms each photo with Cloudinary's authenticated API (WebP, size, pixels), then attaches them in one transaction; repeatable |
| POST | /api/recovery/preview | admin | maintained recovery/catalog.ts; actor-bound preview |
| POST | /api/recovery/commit | admin | maintained recovery/catalog.ts; closed-store transaction/ledger |
| POST | /api/auth/login | login | Login.js → maintained auth/sessions.ts and auth/cookies.ts; compatibility URL adapter |
| POST | /api/auth/logout | staff | Login.js → maintained auth/sessions.ts and auth/cookies.ts; compatibility URL adapter |
| POST | /api/auth/logout-all | staff | Login.js → maintained auth/sessions.ts and auth/cookies.ts; compatibility URL adapter |
| GET | /api/auth/me | staff | Login.js → maintained auth/sessions.ts and auth/cookies.ts; compatibility URL adapter |
| POST | /api/auth/signup | admin | Maintained serialized staff provisioning and actor audit; retained URL adapter |
| GET | /api/auth/users | admin | Maintained bounded active staff projection; retained URL adapter |
| DELETE | /api/auth/users/:id | admin | Maintained transactional deactivation/session revocation and actor audit; no deletion |
| POST | /api/products | admin | Maintained catalog creation/ID/initial-stock ledger transaction; retained Drive upload adapter |
| GET | /api/products | public | Maintained bounded compatibility catalog reads; anonymous publication enforced, verified staff drafts |
| GET | /api/products/search | public | Maintained bounded compatibility catalog reads; anonymous publication enforced, verified staff drafts |
| GET | /api/products/needs-action | admin | Read-only paginated draft review queue; identity, classification, prescription, content and image filters; no catalogue writes |
| GET | /api/products/images/:filename | public | Maintained exact current/history raster reference lookup; bounded Drive provider |
| GET | /api/products/category/:categoryId | public | Maintained bounded compatibility catalog reads; anonymous publication enforced, verified staff drafts |
| GET | /api/products/details/:productId | public | Maintained bounded compatibility catalog reads; anonymous publication enforced, verified staff drafts |
| GET | /api/products/:id | public | Maintained bounded compatibility catalog reads; anonymous publication enforced, verified staff drafts |
| DELETE | /api/products/:id | admin | maintained media/retention.ts archive; references retained |
| PUT | /api/products/publish/:productId | admin | Maintained transactional visibility/money validation and actor audit. Flips the state; kept for an older website |
| PUT | /api/products/live/:productId | admin | Sets the chosen state (`{live}`), same validation and audit; a request that changes nothing writes nothing |
| PUT | /api/products/:id | admin | maintained inventory transaction/ledger; retained Drive upload adapter |
| POST | /api/category | admin | Maintained media metadata/reference creation; retained Drive upload |
| GET | /api/category | public | Maintained bounded category reads; anonymous visibility enforced, verified staff drafts |
| GET | /api/category/images/:filename | public | Maintained exact current/history raster reference lookup; bounded Drive provider |
| GET | /api/category/:id | public | Maintained bounded category reads; anonymous visibility enforced, verified staff drafts |
| PUT | /api/category/disable/:id | admin | Maintained transactional visibility and actor audit |
| PUT | /api/category/:id | admin | Maintained metadata validation and reference-preserving replacement; retained Drive upload |
| DELETE | /api/category/:id | admin | maintained media/retention.ts archive; references retained |
| GET | /api/taxonomy | public | Hierarchy read; shoppers get visible records, staff sessions get hidden ones; product counts only with counts=1 |
| POST | /api/taxonomy/main-categories | admin | Maintained catalog/taxonomy.ts transaction and audit |
| PUT | /api/taxonomy/main-categories/:id | admin | Maintained catalog/taxonomy.ts; hide and show carry to its sections |
| DELETE | /api/taxonomy/main-categories/:id | admin | Archive when empty; record retained |
| POST | /api/taxonomy/sections | admin | Creates a categories record in the hierarchy |
| PUT | /api/taxonomy/sections/:id | admin | Rename, Arabic name and main category |
| POST | /api/taxonomy/subcategories | admin | Maintained catalog/taxonomy.ts transaction and audit |
| PUT | /api/taxonomy/subcategories/:id | admin | Rename, hide, or move while empty |
| DELETE | /api/taxonomy/subcategories/:id | admin | Archive when no product is assigned |
| PUT | /api/taxonomy/order | admin | Complete ordering of one group |
| POST | /api/taxonomy/images/remove | admin | Unlinks a picture; audited, storage retained |
| POST | /api/taxonomy/products | admin | Places products of one section in a subcategory |
| POST | /api/taxonomy/placements | admin | Lists products in one more category, or takes them out of one (extra places) |
| PUT | /api/taxonomy/seo | admin | Search title, description, heading and page text of one main category, section or subcategory; whole copy replaced, audited |
| POST | /api/taxonomy/move | admin | Moves products to a section or subcategory (`dryRun` previews); only category and subcategory change; one audit batch |
| POST | /api/taxonomy/move/undo | admin | Reverses one move batch for products still where it put them |
| GET | /api/taxonomy/starter | admin | Read-only list of what the suggested starting hierarchy would add |
| POST | /api/taxonomy/starter | admin | Adds its next step (empty body); refused once finished or when staff made their own main categories |
| POST | /api/banners | admin | Maintained metadata/destination validation/reference creation; retained Drive upload |
| GET | /api/banners | public | Maintained bounded banner list or exact current/history raster lookup; bounded Drive provider |
| GET | /api/banners/images/:filename | public | Maintained bounded banner list or exact current/history raster lookup; bounded Drive provider |
| DELETE | /api/banners/:id | admin | maintained media/retention.ts archive; references retained |
| POST | /api/batch | admin | Maintained bounded catalog batch transaction; blocked during recovery before upload |
| PUT | /api/store/status | admin | storeRouter.js → maintained store/service.ts |
| GET | /api/store/status | public | storeRouter.js → maintained store/service.ts |
| POST | /api/store/cart/add | public | storeRouter.js → maintained store/service.ts |
| POST | /api/orders | public | Orderrouter.js → maintained transaction commerce; subscription/email adapters |
| POST | /api/orders/quote | public | Orderrouter.js → maintained transaction commerce; subscription/email adapters |
| POST | /api/orders/email | admin | Maintained bounded administrative email/SMTP policy; retained Nodemailer/socket adapter |
| POST | /api/orders/subscribe | staff | Maintained notifications/subscriptions.ts; validated endpoint/keys and atomic current active staff ownership |
| DELETE | /api/orders/subscribe | staff | Maintained notifications/subscriptions.ts; bounded atomic current active staff unsubscribe behind retained adapter |
| GET | /api/orders | orders | Maintained bounded native legacy order list, server city scope and historical/snapshot compatibility |
| GET | /api/orders/:id | orders | Maintained scoped native order detail; immutable snapshots and explicit missing legacy references |
| PUT | /api/orders/edit/:orderId | admin | Orderrouter.js → maintained transaction commerce; subscription/email adapters |
| PUT | /api/orders/:orderId | orders | Orderrouter.js → maintained transaction commerce; subscription/email adapters |
| PUT | /api/orders/cancel/:orderId | orders | Orderrouter.js → maintained transaction commerce; subscription/email adapters |
| PUT | /api/orders/decline-cancel/:orderId | admin | Orderrouter.js → maintained commerce (administrator declines a staff cancellation request) |
| POST | /api/whatsapp/image | admin | Maintained poster metadata/reference creation; retained Drive upload and realtime adapter |
| GET | /api/whatsapp/image | admin | Maintained bounded poster list/projection; archived assets hidden from lists |
| GET | /api/whatsapp/image/:filename | public | Maintained bounded raster/reference lookup; archived shared URLs retained; Drive provider adapter |
| DELETE | /api/whatsapp/image/:id | admin | maintained media/retention.ts archive; references retained |
| POST | /api/whatsapp/s | admin | Maintained bounded sender and actor/digest receipt; compatibility JSON adapter |
| POST | /api/whatsapp/sr | admin | Explicit 410 retired demo URL; no provider/database effect |
| POST | /api/whatsapp | admin | Explicit 410 retired demo URL; no provider/database effect |
| POST | /api/whatsapp/text | admin | Maintained accepted-message transaction and bounded sender; compatibility redirect adapter |
| GET | /api/whatsapp/reports | admin | Maintained bounded report pages; existing last-100 broadcast window |
| GET | /api/whatsapp/recipients | admin | Maintained bounded recipient projection; existing opt-out values retained |
| GET | /api/whatsapp/messages/:recipient | admin | Maintained validated paged conversation history; internal receipt/provider fields excluded |
| POST | /api/whatsapp/webhook | webhook | Maintained signed normalized inbox/receipt transaction; retained realtime adapter |
| GET | /api/whatsapp/webhook | verification | whatsapp.js → Meta/Drive/conversation/report adapters |

## Background and provider operations

- Shared `orders/commerce.ts` atomically writes product stock, orders, counter, receipts/outbox and cancellation history/restock. Both HTTP stacks use it.
- Maintained notification workers lease/drain order jobs; `notifications/email.ts` owns confirmation content and bounded SMTP delivery through retained Nodemailer/socket adapters. At least once; acceptance/crash can duplicate delivery. The persistent Express entry point owns and drains the worker. Administrative email is bounded but has no durable retry receipt.
- `auth/realtime.ts` authenticates/rechecks Socket.IO behind compatibility exports; SSE invalidations reauthorize every recipient. The optional shared-bus contract is locally tested; deployment bus/instance monitoring configuration belongs to the host.
- Maintained `auth/administration.ts` provisions password hashes and deactivates accounts with actor audits, serialized privilege checks and transactional session revocation; `Login.js` retains the URLs. `auth/sessions.ts` and `auth/cookies.ts` own sessions/quotas through compatibility exports. Existing identifiers/history are never deleted by account removal.
- Drive creates/streams products/categories/banners/WhatsApp posters. All four media removal adapters now archive documents/assets. Category/Drive product replacements record prior references; old product/category filenames resolve through history. Maintained Cloudinary upload/reconciliation is additive; bounded Drive transport ownership is maintained; hosted provider parity remains a gate.
- Maintained Meta sender/actor-key receipts bound acceptance, uncertain sends and local transaction retries. Signed inbox receipts commit effects and processed state together. Retained realtime/report readers preserve contracts; real delivery and uncertain-send reconciliation require operator evidence.
- Maintained notifications/subscriptions.ts and push-outbox.ts own current-staff atomic preferences, durable delivery receipts, retry/backoff, expiry and uncertain-response quarantine. Real delivery configuration/parity remains a hosting gate.
- Recovery/bootstrap/commerce/index CLI apply operations are explicit maintenance actions, never builds/startup. Recovery creates no lost history.

## Next admin routes and consumers

`/admin/login` and protected `/admin/{dashboard,products,categories,banners,orders,whatsapp,users,notifications,settings,batch}` use `lib/admin/policy.ts`, authenticated no-cache gateway and retained boundary. Products include create/detail/edit and sale/disabled/out-of-stock views; orders include status/billing/cancellation; WhatsApp includes conversations/templates/posters/broadcast/reports. Public Next checkout/quote gateway uses modular commerce. CHECKOUT_ENABLED gates ordering. Legacy redirects remain reversible.

## Fallback dependencies

- Held source-retirement candidate removes `frontend/` after route/caller/browser parity, under the renewed owner instruction. Byte-verified brand assets and public URLs remain; rollback source/artifact is `871bf4f`. This candidate cannot merge before hosted acceptance.
- Active `e2e-servers.mjs`, commerce/admin/customer browser regressions and bundle budgets now use compiled Next. No active old frontend build consumer remains.
- Root build/start remain retained backend contracts. Backend dependencies support Express/native MongoDB, sessions/bcrypt, Google Drive/Sharp/Multer, SMTP, Socket.IO, Meta and CSV.
- Production retirement still requires hosted acceptance, traffic observation and rollback; source deletion is confined to a held separately reviewed candidate. Compatibility database fields and surviving media have not contracted.
- CDN scalar/array filenames, Drive IDs, Cloudinary URLs, historical order lines/snapshots, cookie names, outbox/receipt/counter collections are compatibility contracts. Preserve all until replacements pass.

## Verification

Inventory regression compares mounted routers with every documented policy/route. Extraction tests verify domain and retained HTTP parity against disposable MongoDB. Provider effects require injected adapters and outage/retry tests. Security and integrity precede interface polish.

Staff push sender/worker ownership now resides in maintained notifications/push.ts and push-outbox.ts behind integrations/push.cjs. It is explicitly disabled pending provider/key/browser acceptance. Additive committed-job fields and majority delivery receipts preserve email and commerce contracts; uncertain outcomes never auto-replay. See STAFF_PUSH_DELIVERY_2026-10-04.md.

The unreferenced Whatsapp/WhatsappPoster/whatsappBulkReport Mongoose source schemas are removed after native maintained write/read ownership. No database schema contraction/index removal or media deletion occurs. All WhatsApp reads now have maintained owners; external omitted-limit consumers and hosted history/provider parity remain acceptance gates. See WHATSAPP_READ_OWNERSHIP_2026-10-04.md.

Order reads now have maintained compatibility-reads.ts ownership with preserved DTO/status/RBAC contracts and bounded native reference batches. The unused source Order schema is removed, without removing any database fields/indexes/documents. Omitted-limit external callers and unusually large historical reference batches remain explicit hosted gates. See ORDER_READ_OWNERSHIP_2026-10-04.md.

All application Mongoose model queries and the remaining model source files are removed following maintained business read/write ownership. Catalog upload prechecks now use native maintained validation. The retained pool still uses Mongoose 9 at this step; provider transports/shared boundary/session/realtime/startup adapters remain explicit runtime dependencies. No database fields/indexes/assets are contracted. See CATALOG_MEDIA_READ_OWNERSHIP_2026-10-04.md.

The native persistent pool now replaces ambient Mongoose connection fallbacks. Both API contracts, sessions, signed inbox and workers receive the same URI-selected database. Mongoose runtime/lockfile ownership is retired without deleting stored fields, indexes or receipts. Source adapters remain for production URLs/security/provider transport until hosted parity. See NATIVE_PERSISTENT_DATABASE_2026-10-04.md.

Session/cookie/CSRF ownership now lives in maintained auth/sessions.ts and auth/cookies.ts. The retained CommonJS path only forwards compatibility exports; both HTTP contracts share current identity/receipt/quotas. No token/account/history migration or production credential rotation. See SESSION_OWNERSHIP_2026-10-04.md.

The retained default-deny route map and exact-origin/current-administrator Socket.IO facade now have maintained auth/retained-policy.ts and auth/realtime.ts ownership. CommonJS files are compatibility exports; event names/payloads and optional shared-bus contract remain. The independent retained boundary still enforces server authorization before effects. See RETAINED_AUTH_BOUNDARY_2026-10-04.md.

Unreferenced admin-input/admin-pagination/catalog-query source validators and database/db.js configuration stub are retired; administrator tests now check maintained production validation owners. No active API/data/media contract changes. See UNUSED_VALIDATOR_RETIREMENT_2026-10-04.md.

Retained CSV decoding now uses maintained imports/csv.ts and catalog/csv.ts with bounded memory multipart storage; csvtojson is removed. Recovery block runs before parsing and the maintained transactional creation owner still supplies commercial/identity/ledger behavior. No existing files/media are deleted. See BOUNDED_CATALOG_CSV_2026-10-04.md.

Marketing artwork (2026-10-23): staff may upload a bounded, decoded raster through the existing signed media transport. The asset is retained separately from product records; it does not change catalogue images or stock.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | /api/media/marketing | staff | Upload reviewed campaign artwork; server validation, signed storage and retained asset record |
| POST | /api/media/artwork/sign | staff | Signs direct tickets for marketing (staff) or banner, category and poster (admin) artwork; no image bytes reach the API |
| POST | /api/media/artwork/commit | staff | Verifies each uploaded asset with storage and records it once; the domain enforces the role per kind |

| Method | Route | Access |
| --- | --- | --- |

## Branch order routing additions (2026-11-06)

| Method | Path | Access | Owner |
| --- | --- | --- | --- |
| GET | /api/auth/order-routing | admin | Maintained routing health |
| PUT | /api/auth/order-routing | admin | Revision-checked audited routing configuration |
| POST | /api/auth/order-routing/preview | admin | Read-only address test using the saved routing policy |
| PUT | /api/auth/users/:id/assignment | admin | Serialized staff branch assignment |
| PUT | /api/auth/users/:id/password | admin | Administrator sets a staff password; ends that account's sessions; audited without the password (owner-only once owners are named)
| POST | /api/auth/password | staff | Staff change their own password with the current one; ends all their sessions; audited
| GET | /api/orders/receiving | orders | Scoped receiving signals |
| GET | /api/orders/counts | orders | Open-queue counts (pending, confirmed, packed, dispatched, address review) within the staff member's scope |
| GET | /api/orders/events | orders | Data-free order-change stream (server-sent events) fed by one change stream per API process |
| POST | /api/orders/events/ticket | orders | Mints a one-time 30 s ticket (stored hashed, TTL-indexed) for the direct stream; also allowed for branch store accounts |
| GET | /api/orders/events/stream | stream | Same data-free stream, authenticated by the one-time `X-Stream-Ticket` header instead of a cookie; ends after 5 minutes |
| PUT | /api/orders/:id/routing | admin | Audited delivery-area correction |
| POST | /api/orders/:id/confirm | orders | Scoped pending-to-confirmed transition |
| POST | /api/orders/:id/pack | orders | Scoped confirmed-to-packed transition |
| POST | /api/orders/:id/adjust | orders | Scoped confirmed-to-packed transition |

## Polygon delivery (2026-11-06)

| Method | Path | Access | Owner |
| --- | --- | --- | --- |
| POST | /api/auth/delivery-place-search | admin | Explicit cached UAE place search; shared geocoder quota |
| GET | /api/auth/delivery-zones | admin | Delivery zone settings and branch configuration |
| GET | /api/auth/branch-inventory | admin | Bounded main-stock view (legacy response shape) |
| POST | /api/auth/delivery-zone | admin | Audited polygon save; optional atomic enableDelivery |
| POST | /api/auth/delivery-zone-delete | admin | Soft deletion |
| POST | /api/auth/delivery-settings | admin | Explicit delivery activation |
| POST | /api/auth/branch-inventory | admin | Retired allocation write; 409 BRANCH_STOCK_RETIRED |
| PUT | /api/orders/:id/branch | admin | Covered branch reassignment; main reservation unchanged |

Branch-owned store login and unified setup (7 November 2026):

| Method | URL | Access |
| --- | --- | --- |
| GET | /api/auth/branches | admin |
| POST | /api/auth/branches | admin |
| POST | /api/auth/branch-login | admin |

| GET | /api/orders/notification-settings | staff | Notification readiness and public application-server key only |

| GET | /api/auth/branch-login-availability | admin | Bounded login check and free suggestion; no account details |
