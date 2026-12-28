import { artworkResultSchema, artworkTicketSchema, qualityReportSchema, enrichmentQueueSchema, enrichmentQuerySchema, enrichmentExportQuerySchema, barcodeGtinResultSchema, enrichmentPreviewResultSchema, enrichmentApplyResultSchema } from '@almina/contracts';
import { staffActivityPageSchema, staffActivityQuerySchema, activitySummaryQuerySchema, activityEntriesQuerySchema, activitySummarySchema, activityEntriesSchema, activityProductsQuerySchema, activityProductsSchema } from '@almina/contracts';
import { deviceListSchema, deviceSavedSchema, deviceRemovedSchema } from '@almina/contracts';
import { staffAlertQuerySchema,staffAlertFeedSchema,staffAlertPreferencesSchema,staffAlertRulesSchema } from '@almina/contracts';
import {searchQuerySchema,searchAdminSchema,searchTestSchema} from '@almina/contracts/search';
import { catalogueListQuerySchema, catalogueQueueQuerySchema, catalogueListSchema, catalogueQueueSchema, catalogueVisibilityResultSchema, productContentNames, subcategoryAssignResultSchema, productMoveResultSchema, starterPreviewSchema, starterStepSchema, isTaxonomyConflict } from '@almina/contracts';
import { customerListQuerySchema, customerListSchema, orderSourceSchema } from '@almina/contracts';
import { productLiveResultSchema, pharmacyListQuerySchema, pharmacyProductListSchema, pharmacyAvailabilityResultSchema } from '@almina/contracts';
import { z } from "zod";
import { orderFulfilmentSchema, orderPaymentSchema, reviewRequestSettingsSchema, taxIssuersSchema } from '@almina/contracts';
import { branchLoginAvailabilitySchema,branchLoginAvailabilityQuerySchema,storeAccountRouteAllowed, operationsSnapshotSchema,branchWorkspaceSchema } from '@almina/contracts';
export const identitySchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i),
  username: z.string(),
  name: z.string(),
  role: z.enum(["admin", "user"]),
  cities: z.array(z.string()),
  branchId: z.uuid().nullable().optional(),
  accountType: z.literal("branch").optional(),
  owner: z.boolean().optional(),
});
export type Identity = z.infer<typeof identitySchema>;
export type AdminRecord = Record<string, unknown>;
export const sections = [
  "branches", "delivery-zones",
  "dashboard",
  "operations",
  "products",
  "needs-action",
  "categories",
  "brands",
  "banners",
  "orders",
  "whatsapp",
  "users",
  "notifications",
  "settings",
  "batch",
  "catalog-import",
  "catalogue-quality",
  "growth",
  "customers",
  "search",
  "wholesale",
  "marketing",
  "activity",
  "account",
] as const;
export type Section = (typeof sections)[number];
/** Areas that move to the owners once owners are designated: staff accounts, branches and delivery, store settings, operations, WhatsApp and marketing. */
export const ownerOnlySections: ReadonlySet<string> = new Set(["users", "branches", "delivery-zones", "operations", "settings", "whatsapp", "marketing", "customers"]);
const ownerOnlyPath = /^(?:auth\/(?:users|signup|branches|branch-login|branch-login-availability|branch-inventory|delivery-zones?|delivery-zone-delete|delivery-settings|delivery-place-search|order-routing)(?:\/.*)?|operations|store\/status|tax-issuers|review-requests|customers(?:\/.*)?|whatsapp(?:\/.*)?)$/;
/** `owner` is present only once owners are designated: true for them, false for everyone else. */
export function canVisit(role: Identity["role"], section: string, accountType?: Identity["accountType"], owner?: boolean) {
  // Activity is the owners' alone; staff accounts are theirs once owners exist. The server enforces both: this only hides the link.
  // Everyone with a personal login (not a shared store login) can change their own password.
  if (section === "account") return accountType !== "branch";
  // Owners see the log. While no owner is named, administrators see the setup steps instead.
  if (section === "activity") return owner === true || (owner === undefined && role === "admin" && accountType !== "branch");
  if (owner === false && ownerOnlySections.has(section)) return false;
  if (accountType === "branch") return ["orders", "products", "notifications"].includes(section);
  return (
    role === "admin" ||
    ["dashboard", "products", "orders", "notifications", "marketing"].includes(section)
  );
}
const id = "[a-fA-F0-9]{24}";
const uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const rules: [string, string, "admin" | "staff" | "login"][] = [
  ['GET','orders/notifications','staff'],['POST','orders/notifications/read','staff'],['GET','orders/notifications/preferences','staff'],['PUT','orders/notifications/preferences','staff'],['POST','orders/notifications/test','staff'],['GET','orders/notifications/rules','admin'],['PUT','orders/notifications/rules','admin'],
  ['POST','auth/delivery-place-search','admin'],
  ['GET','auth/branch-login-availability','admin'], ['GET','auth/branches','admin'], ['POST','auth/branches','admin'], ['POST','auth/branch-login','admin'],
  ['GET','auth/delivery-zones','admin'], ['GET','auth/branch-inventory','admin'],
  ...['delivery-zone','delivery-zone-delete','delivery-settings','branch-inventory'].map(path=>['POST','auth/'+path,'admin'] as [string,string,'admin']),
  ['PUT',`orders/${id}/branch`,'admin'],
  ['GET', 'auth/order-routing', 'admin'], ['PUT', 'auth/order-routing', 'admin'], ['POST', 'auth/order-routing/preview', 'admin'], ['PUT', `auth/users/${id}/assignment`, 'admin'],
  ['POST', `orders/${id}/confirm`, 'staff'], ['POST', `orders/${id}/pack`, 'staff'], ['POST', `orders/${id}/adjust`, 'staff'],
  ['GET', 'orders/notification-settings', 'staff'], ['GET', 'orders/receiving', 'staff'], ['GET', 'orders/counts', 'staff'], ['PUT', `orders/${id}/routing`, 'admin'],
  ['GET','customers','admin'],['GET',`customers/order-source/${id}`,'admin'],
  ['GET','activity','admin'],['GET','activity/summary','admin'],['GET','activity/entries','admin'],['GET','activity/products','admin'],
  ['GET','devices','admin'],['POST','devices','staff'],['PUT',`devices/${uuid}`,'staff'],['DELETE',`devices/${uuid}`,'staff'],
  ['GET','tax-issuers','admin'],['PUT','tax-issuers','admin'],['GET','review-requests','admin'],['PUT','review-requests','admin'],
  ['GET','search','admin'],['GET','search/test','admin'],...['synonyms','rules','enrichment','query'].map(kind=>['POST','search/'+kind,'admin'] as [string,string,'admin']),
  ['GET', 'products/needs-action', 'admin'],
  ['GET', 'products/catalogue', 'staff'], ['GET', 'products/queue', 'admin'], ['POST', 'products/visibility', 'admin'], ['POST', 'products/type', 'admin'],
  ['GET', 'products/pharmacy/list', 'staff'], ['POST', 'products/pharmacy/availability', 'staff'],
  ['GET', 'products/quality', 'admin'], ['GET', 'products/enrichment', 'admin'], ['GET', 'products/enrichment/export', 'admin'],
  ['POST', 'products/enrichment/preview', 'admin'], ['POST', 'products/enrichment/apply', 'admin'], ['POST', 'products/gtin-from-barcode', 'admin'],
  ['GET', 'operations', 'admin'],
  ['POST','media/marketing','staff'],
  ['POST','media/artwork/sign','staff'],['POST','media/artwork/commit','staff'],
  ['GET','catalog-import/template','admin'],
  ...['preview','commit','report','rollback'].map(action=>['POST',`catalog-import/${action}`,'admin'] as [string,string,'admin']),
  ["POST", "auth/login", "login"],
  ["GET", "auth/me", "staff"],
  ["POST", "auth/logout", "staff"],
  ["POST", "auth/logout-all", "staff"],
  ["GET", "auth/users", "admin"],
  ["POST", "auth/signup", "admin"],
  ["DELETE", `auth/users/${id}`, "admin"],
  ["PUT", `auth/users/${id}/password`, "admin"],
  ["POST", "auth/password", "staff"],
  ["GET", "products", "staff"],
  ["GET", "products/search", "staff"],
  ["GET", `products/${id}`, "staff"],
  ["POST", "products", "admin"],
  ["POST", `media/products/${id}`, "admin"],
  ["POST", `media/products/${id}/sign`, "admin"],
  ["POST", `media/products/${id}/commit`, "admin"],
  ["PUT", `products/${id}`, "admin"],
  ["PUT", `products/publish/${id}`, "admin"],
  ["PUT", `products/live/${id}`, "admin"],
  ["DELETE", `products/${id}`, "admin"],
  ["GET", "category", "admin"],
  ["GET", `category/${id}`, "admin"],
  ["POST", "category", "admin"],
  ["PUT", `category/${id}`, "admin"],
  ["PUT", `category/disable/${id}`, "admin"],
  ["DELETE", `category/${id}`, "admin"],
  ["GET", "taxonomy", "admin"],
  ...["main-categories", "sections", "subcategories"].map(level => ["POST", `taxonomy/${level}`, "admin"] as [string, string, "admin"]),
  ...["main-categories", "sections", "subcategories"].map(level => ["PUT", `taxonomy/${level}/${id}`, "admin"] as [string, string, "admin"]),
  ["DELETE", `taxonomy/main-categories/${id}`, "admin"],
  ["DELETE", `taxonomy/subcategories/${id}`, "admin"],
  ["PUT", "taxonomy/order", "admin"],
  ["POST", "taxonomy/images/remove", "admin"],
  ["POST", "taxonomy/products", "admin"],
  ["POST", "taxonomy/placements", "admin"],
  ["PUT", "taxonomy/seo", "admin"],
  ["POST", "taxonomy/move", "admin"],
  ["POST", "taxonomy/move/undo", "admin"],
  ["GET", "taxonomy/starter", "admin"],
  ["POST", "taxonomy/starter", "admin"],
  ["GET", "banners", "admin"],
  ["POST", "banners", "admin"],
  ["DELETE", `banners/${id}`, "admin"],
  ["GET", "orders", "staff"],
  ["GET", `orders/${id}`, "staff"],
  ["PUT", `orders/${id}`, "staff"],
  ["PUT", `orders/cancel/${id}`, "staff"],
  ["PUT", `orders/decline-cancel/${id}`, "admin"],
  ["PUT", `orders/edit/${id}`, "admin"],
  ["POST", "orders/subscribe", "staff"],
  ["DELETE", "orders/subscribe", "staff"],
  ["GET", "store/status", "admin"],
  ["PUT", "store/status", "admin"],
  ["POST", "batch", "admin"],
  ["GET", "recovery/template", "admin"],
  ["POST", "recovery/preview", "admin"],
  ["POST", "recovery/commit", "admin"],
  ["GET", "whatsapp/recipients", "admin"],
  ["GET", "whatsapp/reports", "admin"],
  ["GET", "whatsapp/image", "admin"],
  ["POST", "whatsapp/image", "admin"],
  ["DELETE", `whatsapp/image/${id}`, "admin"],
  ["GET", "whatsapp/messages/\\+?[0-9]{1,20}", "admin"],
  ["POST", "whatsapp/text", "admin"],
  ["POST", "whatsapp/s", "admin"],
];
export function accessPolicy(method: string, path: string) {
  if (path.includes("%") || path.includes("..") || path.includes("\\"))
    return undefined;
  return rules.find(
    ([verb, pattern]) =>
      verb === method && new RegExp(`^${pattern}$`).test(path),
  )?.[2];
}
const listQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10000).default(0),
  })
  .strict();
export function upstreamQuery(path: string, input: URLSearchParams): string {
  if (new Set(input.keys()).size !== [...input.keys()].length)
    throw new Error("Invalid query");
  const values = Object.fromEntries(input);
  if(path==='taxonomy')return new URLSearchParams(z.object({counts:z.literal('1').optional()}).strict().parse(values) as Record<string,string>).toString();
  if(path==='devices'||path.startsWith('devices/')){z.object({}).strict().parse(values);return '';}
  if(path==='customers')return new URLSearchParams(Object.entries(customerListQuerySchema.parse(values)).filter(([,value])=>value!==undefined).map(([key,value])=>[key,String(value)])).toString();
  if(path.startsWith('customers/')){z.object({}).strict().parse(values);return '';}
  if(path==='activity')return new URLSearchParams(staffActivityQuerySchema.partial().parse(values) as Record<string,string>).toString();
  if(path==='activity/products')return new URLSearchParams(activityProductsQuerySchema.parse(values) as Record<string,string>).toString();
  if(path==='activity/summary'||path==='activity/entries')return new URLSearchParams((path==='activity/summary'?activitySummaryQuerySchema:activityEntriesQuerySchema).parse(values) as Record<string,string>).toString();
  if(path==='orders/notifications')return new URLSearchParams(Object.entries(staffAlertQuerySchema.parse(values)).filter((entry):entry is [string,string]=>typeof entry[1]==='string')).toString();
  if(path==='auth/branch-login-availability')return new URLSearchParams(branchLoginAvailabilityQuerySchema.parse(values)).toString();
  if(path==='search/test'){const query=searchQuerySchema.parse(values);return new URLSearchParams(Object.entries(query).filter(([,value])=>value!==undefined).map(([key,value])=>[key,String(value)])).toString();}
  if (path === 'products/enrichment' || path === 'products/enrichment/export') {
    const parsed = (path.endsWith('/export') ? enrichmentExportQuerySchema : enrichmentQuerySchema).parse(values);
    return new URLSearchParams(Object.entries(parsed).map(([key, value]) => [key, String(value)])).toString();
  }
  if (path === 'products/pharmacy/list') return new URLSearchParams(Object.entries(pharmacyListQuerySchema.parse(values)).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
  if (path === 'products/quality') { if (input.size) throw new Error('Invalid query'); return ''; }
  if (path === 'products/catalogue' || path === 'products/queue') {
    const parsed = (path === 'products/queue' ? catalogueQueueQuerySchema : catalogueListQuerySchema).parse(values);
    return new URLSearchParams(Object.entries(parsed).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString();
  }
  if (path === 'products/needs-action') {
    const query = listQuery.extend({ q: z.string().trim().min(1).max(80).optional(),
      reason: z.enum(['all', 'identity', 'classification', 'prescription', 'content', 'images', 'missing-photo']).default('all'),
      status:z.enum(['drafts','published','all']).default('drafts'),
    }).parse(values);
    return new URLSearchParams(Object.entries(query).map(([key,value]) => [key,String(value)])).toString();
  }
  if (["products", "products/search"].includes(path)) {
    const query = listQuery
      .extend({
        q: z.string().min(1).max(80).optional(),
        view: z.enum(["all", "sale", "outofstock", "disabled"]).default("all"),
        category: z
          .string()
          .regex(/^[a-f0-9]{24}$/i)
          .optional(),
      })
      .parse(values);
    const filter = {
      ...(query.view === "sale" ? { sale: true } : {}),
      ...(query.view === "outofstock" ? { stock: 0 } : {}),
      ...(query.view === "disabled" ? { disabled: true } : {}),
      ...(query.category ? { category: query.category } : {}),
    };
    if (path.endsWith("/search") && !query.q) throw new Error("Missing search");
    return new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
      filter: JSON.stringify(filter),
      ...(query.q ? { q: query.q } : {}),
    }).toString();
  }
  if(path==='auth/branch-inventory'){if(input.size===0)return ''; const parsed=z.object({branchId:z.uuid(),q:z.string().max(60).optional(),before:z.string().regex(/^[a-f0-9]{24}$/i).optional()}).strict().parse(values);return new URLSearchParams({branchId:parsed.branchId,...(parsed.q?{q:parsed.q}:{}),...(parsed.before?{before:parsed.before}:{})}).toString();}
  if (path === "auth/users") {
    const query = z
      .object({
        limit: z
          .string()
          .regex(/^(?:[1-9][0-9]?|100)$/)
          .default("25"),
        before: z
          .string()
          .regex(/^[a-f0-9]{24}$/i)
          .optional(),
      })
      .strict()
      .parse(values);
    return new URLSearchParams({
      limit: query.limit,
      ...(query.before ? { before: query.before } : {}),
    }).toString();
  }
  if (path === "orders") {
    const query = listQuery
      .extend({
        review: z.literal("1").optional(),
        q: z.string().trim().min(3).max(40).optional(),
        branch: z.uuid().optional(),
        status: z
          .enum([
            "pending",
            "confirmed",
            "packed",
            "dispatched",
            "cancelled",
            "refunded",
          ])
          .optional(),
      })
      .parse(values);
    return new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
      ...(query.status ? { status: query.status } : {}),
      ...(query.review ? { review: query.review } : {}),
      ...(query.q ? { q: query.q } : {}),
      ...(query.branch ? { branch: query.branch } : {}),
    }).toString();
  }
  if (
    [
      "category",
      "banners",
      "whatsapp/recipients",
      "whatsapp/reports",
      "whatsapp/image",
    ].includes(path)
  ) {
    const query = listQuery.parse(values);
    return new URLSearchParams({
      limit: String(query.limit),
      offset: String(query.offset),
    }).toString();
  }
  if (/^whatsapp\/messages\/\+?[0-9]{1,20}$/.test(path)) {
    const query = listQuery.extend({ offset: z.coerce.number().int().min(0).max(100000000).default(0) }).parse(values);
    return new URLSearchParams({ limit: String(query.limit), offset: String(query.offset) }).toString();
  }
  z.object({}).strict().parse(values);
  return "";
}
// Explicit recursive projection: provider IDs, hashes, subscriptions and unexpected fields never reach a browser.
const fields = new Set([
  "logins", "username", "disabled", "turnedOffByPharmacy", "items", "reasons", "missingPhoto", "zoneId", "zoneName", "zoneRevision", "deliveryAssignment", "enabled", "kind", "location", "latitude", "longitude", "point", "hours", "geometry", "coordinates", "type", "zones", "settings", "priority", "color", "deliveryFeeMinor", "minimumOrderMinor", "estimatedMinutes", "availableGlobal", "branchStock", "branchId", "branchName", "routing", "areaId", "areaLabel", "needsReview", "revision", "branches", "areaIds", "fallbackBranchId", "staffing", "legacyStaff", "pendingCount", "reviewCount", "oldestPendingAt", "signature", "latestIds", "mode", "rule", "reason", "decidedAt", "acceptOutside", "freeRadius", "radiusKm", "label", "emirate", "deliveryWaiver", "totals", "pending", "confirmed", "packed", "review", "deliveryRate", "source", "distanceM", "trace", "policyRevision",
  ...productContentNames,
  "contactName", "phone", "tradeLicense", "taxRegistrationNumber", "deliveryAddress",
  "published","active","catalogManaged","websiteStockProposed","stockReviewedAt","previewId","errors","warnings","rows","row","field","message","sourceKey","action","productId","total","processed","complete","report","namespace","offset","nextOffset","previousPrice","previousStock","changedFields","unmappedCategories",
  "variantLabel", "familyKey", "familyName", "familyBrand", "familyForm", "familyStrength", "variantSize", "variantFlavour", "variantPackSize",
  "_id",
  "id",
  "username",
  "name",
  "role",
  "cities",
  "expiresAt",
  "product_id",
  "price",
  "stock",
  "barcode",
  "description",
  "sale",
  "salePrice",
  "salePercent",
  "saleType",
  "saleBadge",
  "vat",
  "featured",
  "disabled",
  "images",
  "image",
  "category",
  "color",
  "link",
  "locale",
  "status",
  "orderId",
  "channel",
  "wholesale",
  "businessName",
  "typeId",
  "snapshotAvailable", "couponCode", "couponDiscountMinor", "history", "by", "via", "at",
  "buildingname",
  "flatno",
  "note",
  "payment", "fulfilment",
  "maplink",
  "deliveryFee",
  "totalSalePrice",
  "totalPrice",
  "taxMinor",
  "customer",
  "mobile",
  "whatsapp",
  "email",
  "address",
  "city",
  "emirate",
  "cartItems",
  "quantity",
  "subtotal",
  "total",
  "totalAmount",
  "deliveryCharge",
  "vatAmount",
  "createdAt",
  "updatedAt",
  "dispatched",
  "canceled",
  "cancelled",
  "billno",
  "billamount",
  "handledBy",
  "schemaVersion",
  "lineSnapshots",
  "totalsSnapshot",
  "productId",
  "product",
  "unitPriceMinor",
  "lineTotalMinor",
  "subtotalMinor",
  "totalMinor",
  "deliveryMinor",
  "vatMinor",
  "from",
  "promotionStatus",
  "messages",
  "messageCount", "messageOffset", "hasOlderMessages",
  "content",
  "timestamp",
  "sender",
  "broadcast",
  "messageStatus",
  "errorDetails",
  "recipient",
  "success",
  "count",
  "message", "cloudinaryImages", "mediaRevision", "rows", "errors", "row", "field", "previewId", "hash", "batch", "created", "replayed",
  // Category hierarchy
  "subcategory", "placements", "mainCategories", "sections", "subcategories", "mainCategory", "nameAr", "position", "iconImage", "bannerImage",
  "hiddenWithMain", "productCount", "sectionCount", "seo", "title", "h1", "body", "unassignedCount", "batch", "dryRun", "changed", "sectionChanges", "sectionsChanged", "ordered", "starterAvailable",
]);
/** An order's `payment` is the card payment summary, while `customer.payment` is only a method name. The summary's keys are
 *  accepted here, by shape, so names as general as `state` stay filtered everywhere else. Anything else is filtered as usual. */
function projectEntry(key: string, entry: unknown): unknown {
  if (key === "payment") {
    const summary = orderPaymentSchema.safeParse(entry);
    if (summary.success) return summary.data;
  }
  // Likewise the ordered and supplied amounts of an order, accepted only in their exact shape.
  if (key === "fulfilment") {
    const view = orderFulfilmentSchema.safeParse(entry);
    return view.success ? view.data : undefined;
  }
  return project(entry);
}
export function project(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(project);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => fields.has(key))
        .map(([key, entry]) => [key, projectEntry(key, entry)]),
    );
  return value;
}
export function projectAdminResponse(path: string, value: unknown): unknown {
  // Browser-direct photo upload ticket: exactly the fields Cloudinary needs, each shape-checked, and nothing else (never the secret).
  if(/^media\/products\/[a-fA-F0-9]{24}\/sign$/.test(path))return z.object({cloudName:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),apiKey:z.string().regex(/^[0-9]{1,100}$/),
    uploads:z.array(z.object({publicId:z.string().regex(/^almina\/products\/[a-f0-9-]{36}-[0-4]$/),fields:z.object({allowed_formats:z.literal('webp'),overwrite:z.literal('false'),public_id:z.string().regex(/^almina\/products\/[a-f0-9-]{36}-[0-4]$/),
      timestamp:z.string().regex(/^[0-9]{10}$/),type:z.literal('upload'),api_key:z.string().regex(/^[0-9]{1,100}$/),signature:z.string().regex(/^[a-f0-9]{64}$/)}).strict()}).strict()).min(1).max(5)}).strict().parse(value);
  if(path==='devices'||path.startsWith('devices/'))return z.object({data:z.union([deviceListSchema,deviceSavedSchema,deviceRemovedSchema]),requestId:z.uuid()}).strict().parse(value).data;
  if(path==='customers')return z.object({data:customerListSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(path.startsWith('customers/order-source/'))return z.object({data:orderSourceSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(path==='activity')return z.object({data:staffActivityPageSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(path==='activity/products')return z.object({data:activityProductsSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(path==='activity/summary'||path==='activity/entries')return z.object({data:path==='activity/summary'?activitySummarySchema:activityEntriesSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(/^products\/live\/[a-f0-9]{24}$/i.test(path))return productLiveResultSchema.parse(value);
  if(path==='products/pharmacy/list')return pharmacyProductListSchema.parse(value);
  if(path==='products/pharmacy/availability')return pharmacyAvailabilityResultSchema.parse(value);
  if(path==='products/quality')return qualityReportSchema.parse(value);
  if(path==='products/enrichment')return enrichmentQueueSchema.parse(value);
  if(path==='products/gtin-from-barcode')return barcodeGtinResultSchema.parse(value);
  if(path==='products/enrichment/preview')return enrichmentPreviewResultSchema.parse(value);
  if(path==='products/enrichment/apply')return enrichmentApplyResultSchema.parse(value);
  if(path==='media/artwork/sign')return artworkTicketSchema.parse(value);
  if(path==='media/artwork/commit')return artworkResultSchema.parse(value);
  if(path==='auth/branch-login-availability')return branchLoginAvailabilitySchema.parse(value);
  if(path==='orders/notifications')return staffAlertFeedSchema.parse(value);
  if(path==='orders/notifications/preferences')return staffAlertPreferencesSchema.parse(value);
  if(path==='orders/notifications/rules')return staffAlertRulesSchema.parse(value);
  if(path==='orders/notification-settings')return z.object({enabled:z.boolean(),publicKey:z.string().regex(/^[A-Za-z0-9_-]{87}$/).nullable(),registeredDeviceIds:z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(5)}).strict().parse(value);
  if(path==='auth/branches'||path==='auth/branch-login')return branchWorkspaceSchema.parse(value);
  if(path==='tax-issuers')return z.object({data:taxIssuersSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(path==='review-requests')return z.object({data:reviewRequestSettingsSchema,requestId:z.uuid()}).strict().parse(value).data;
  if(path==='search'||path==='search/test'){const body=z.object({data:path==='search'?searchAdminSchema:searchTestSchema,requestId:z.uuid()}).strict().parse(value);return body.data;}
  if(/^search\/(synonyms|rules|enrichment|query)$/.test(path))return z.object({data:z.object({saved:z.literal(true)}).strict(),requestId:z.uuid()}).strict().parse(value).data;
  if (path === 'products/catalogue') return catalogueListSchema.parse(value);
  if (path === 'products/queue') return catalogueQueueSchema.parse(value);
  if (path === 'products/visibility' || path === 'products/type') return catalogueVisibilityResultSchema.parse(value);
  if (path === 'taxonomy/products' || path === 'taxonomy/placements') return subcategoryAssignResultSchema.parse(value);
  if (path === 'taxonomy/move' || path === 'taxonomy/move/undo') return productMoveResultSchema.parse(value);
  // The preview (GET) and one step of adding it (POST) share this address.
  if (path === 'taxonomy/starter') return z.union([starterPreviewSchema, starterStepSchema]).parse(value);
  return path === 'operations' ? operationsSnapshotSchema.parse(value) : project(value);
}

/** A category change the server refused for a reason the administrator can fix. */
export function categoryConflict(path:string,body:unknown):string|null{if(!/^(?:taxonomy\/|category\/disable\/)/.test(path)||!body||typeof body!=='object'||!('code' in body))return null;return isTaxonomyConflict(body.code)?body.code:null;}

/** Return only reviewed, non-sensitive setup conflict codes for their own routes. */
export function branchSetupConflict(path:string,body:unknown):string|null{if(!body||typeof body!=='object'||!('code' in body))return null;const code=body.code;if(code==='BRANCH_LOGIN_CONFLICT'&&['auth/branches','auth/branch-login'].includes(path))return code;if(code==='BRANCH_STOCK_CONFLICT'&&(path==='auth/branch-inventory'||/^products\/[a-f0-9]{24}$/i.test(path)))return code;if(code==='DELIVERY_SETUP_REQUIRED'&&path==='auth/delivery-settings')return code;if(path==='auth/order-routing'&&['INVALID_TRANSITION','IDEMPOTENCY_CONFLICT','DELIVERY_SETUP_REQUIRED'].includes(String(code)))return String(code);if(/^orders\/[a-f0-9]{24}\/branch$/i.test(path)&&['INVALID_TRANSITION','IDEMPOTENCY_CONFLICT','PRICE_CHANGED'].includes(String(code)))return String(code);return null;}

/** Why a pharmacy's switch was refused: only the two reviewed reasons, never an upstream message. */
export function pharmacySwitchConflict(path: string, body: unknown): string | null {
  if (path !== 'products/pharmacy/availability' || !body || typeof body !== 'object' || !('code' in body)) return null;
  return body.code === 'PRODUCT_UNAVAILABLE' || body.code === 'CATALOG_REVIEW_REQUIRED' ? body.code : null;
}

export function canAccessAdminRoute(user: Identity, method: string, path: string) {
  const policy = accessPolicy(method, path);
  // The pharmacy list and switch belong to pharmacy logins; everyone else has the full product pages, or none.
  if (path.startsWith('products/pharmacy/') && user.accountType !== 'branch') return false;
  if (/^activity(?:\/|$)/.test(path) && user.owner !== true) return false;
  if (user.owner === false && ownerOnlyPath.test(path)) return false;
  return Boolean(policy && (policy !== "admin" || user.role === "admin") && (user.accountType !== "branch" || storeAccountRouteAllowed(method, path)));
}

/** Which admin paths the new commerce API serves (the rest go to the retained API). A query string never changes the answer. */
export function usesCommerceApi(path: string): boolean {
  const base = path.split("?")[0]!;
  return ["search", "tax-issuers", "review-requests", "activity", "devices", "customers"].includes(base) || base.startsWith("customers/") || base.startsWith("search/") || base.startsWith("activity/") || base.startsWith("devices/");
}
