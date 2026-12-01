# Category hierarchy: main category › section › subcategory (1 December 2026)

Released on 1 December 2026: pull request 145, merge commit `24ea20b`, API on Render and website on Vercel. The two
indexes and the starter hierarchy were not applied. The admin button for the starter hierarchy (below) is a later change.

## Design

| Level | Example | Stored in | Products |
|---|---|---|---|
| Main category | Beauty Care | `main_categories` (new) | never stored on a product |
| Section | Hair Care | `categories` (the existing records) | `product.category`, required, unchanged |
| Subcategory | Shampoo | `subcategories` (new) | `product.subcategory`, optional (new) |

The 29 live categories are already at LifePharmacy's middle level, so they stay exactly where they are. Product,
category and order identifiers, category addresses, coupons, wholesale assignments, imports, product families, search and
analytics all keep reading `product.category` as before. Pointing `product.category` at the finest level instead was
rejected: every product refined that way would have silently left coupons and wholesale assignments scoped to its
category, and changed analytics naming.

All new fields are optional. A record saved before this change reads as a section in no main category, and a product
without `subcategory` as listed in its section only.

- `categories`: `mainCategory` (ObjectId), `position`, `nameAr`, `hiddenWithMain`.
- `main_categories`: `name`, `nameAr`, `position`, `disabled`, `iconImage`, `bannerImage`, `createdAt`, archive fields.
- `subcategories`: `category` (section), `name`, `nameAr`, `position`, `disabled`, `cloudinaryImages`, `createdAt`,
  archive fields.
- `products`: `subcategory`.
- `taxonomy_state`: one lock record that every hierarchy change writes, so changes are serialized.

## Rules (enforced by the API)

- A product's subcategory must belong to its section. A mismatched pair is refused (`400`) and nothing is written.
  Changing the section without naming a subcategory clears the old one. An empty value clears it; leaving the field out
  keeps it. A catalogue import row that moves a product also clears it.
- Hiding a **main category** hides its visible sections, and therefore their products, through the existing category
  switch. Showing it restores only the sections it hid. A section cannot be shown while its main category is hidden.
- Hiding a **subcategory** hides its tile and page. Its products stay on sale and listed in the section.
- Hiding a **section** behaves as hiding a category always has.
- Sections and subcategories with nothing on sale are marked for the shop (see Storefront). They appear when staff place
  a live product in them.
- A subcategory with products cannot be moved to another section or archived. A main category with sections cannot be
  archived. Nothing is deleted.
- Names are unique within a level (section names across the whole shop, because imports match them by name).
- Bulk placement changes only the subcategory of products already in that section.

## API

`GET /api/taxonomy` is public (visible records; staff sessions also receive hidden records, and product counts with
`?counts=1`, which only the admin Categories screen requests). All
changes are administrator-only and audited in `catalog_audit`; the exact routes are in
`RETAINED_API_INVENTORY_2026-10-04.md`. Product list reads accept a `subcategory` filter. `GET /api/category` now also
returns `mainCategory`, `position` and `nameAr`. Product lists and `/api/v1/search` also accept `mainCategory`; the API
looks up that main category's visible sections itself and matches nothing if there are none. `/api/v1/search` accepts `subcategory`; it is applied to the current
product records after retrieval, so no Atlas search index change is needed. Pictures use the existing direct signed
upload (`almina/categories/…`); no image bytes pass through the website or API.

## Storefront

- One address form for every level: `/categories/{name}--{id}`. Existing category links are unchanged.
- Every level lists products. A **main category** lists everything in its visible sections and subcategories, under its
  banner, with section chips; the filters and search stay inside it.
- Section and subcategory: the product list, with subcategory chips and a Categories › Main › Section › Subcategory trail.
- `/categories` browses: a rail of main categories (choosing one sets `?group=`), its banner with **View all products**,
  one card per section with subcategory tiles, then plain tiles for sections without any. `/categories/more` lists
  sections in no main category.
- **Desktop header:** "Shop by category" opens a three-column menu: main categories (each links to all its products),
  the sections of the one pointed at or focused, and that section's subcategories. On phones the shopping menu lists the
  main categories.
- The menu's contents are requested from `/api/category-menu?locale=en|ar` when it is first opened (browser 1 minute,
  hosting edge 2 minutes), so ordinary pages carry only the main category names. A staff change can take about two
  minutes to appear in it.
- Once main categories exist, a section or subcategory with nothing on sale is left out of the menu, the browse cards,
  home category tiles and listing links. Its address still opens (unindexed). A main category with sections stays listed.
- **Until the first main category has a visible section, `/categories` and the header menu look as before.**
- Arabic shows `nameAr` where entered and the English name otherwise. Category descriptions and buying notes are in
  Arabic for Arabic shoppers. Product names and page metadata stay English.
- Pictures: staff upload, else an in-stock product photo, else an icon. A main category without a banner shows its name
  on a tinted header.
- The hierarchy is one cached read (10 minutes, purged by saves made through the website), like the category list.
  Main categories and stocked subcategories join the category sitemap.

## Admin

- **Categories** is a tree: add, edit (English and Arabic names, pictures), order, hide, archive, and move a section.
  The square beside every name adds or changes its picture; each main category also has an "Add banner" button.
- The product editor has one searchable picker of full paths. "Add a category" walks the three levels, creates whatever
  is missing and selects it. Saving the product is still a separate, explicit action.
- Products can be filtered by subcategory ("Not in a subcategory" included) and placed in bulk.

## Analytics and privacy

No change to what is sent. `product_category` is still the section name, so the named-category allowlist added in pull
request 144 stays valid; subcategory and main category names are never sent, and every category page reports as
`/categories/:category`. A section created in the new screens is not named by analytics until it is added to the
allowlist. The privacy page needs no change.

## Release order

1. API, then website. Done for the hierarchy on 1 December. A new website against an old API hides what the API does not
   offer; the admin **Categories** screen needs the API first.
2. Indexes (additive, not applied): `v1_product_subcategory_page` on `products` and `taxonomy_subcategory_section` on
   `subcategories`. Listing works without them. Before using `npm run db:indexes:apply`, compare the live indexes with
   `npm run db:indexes:plan`: it creates every planned index, and an expiry index created for the first time starts
   deleting older records at once. Creating only these two is the narrow choice.
3. Optional starter hierarchy: see below.
4. Staff then place products in subcategories (Products → filter by category → "Not in a subcategory" → Set
   subcategory), upload pictures and check Arabic names.

## Starter hierarchy

The tree is `apps/api/src/modules/catalog/starter-tree-plan.ts`. It places existing categories that have no main
category, adds missing Arabic names (including "General"), adds empty subcategories and creates only the six Sports
Nutrition categories marked `create`. It never renames or hides a category, never touches a product and never overrides
a staff choice. Sports Nutrition lists no products until staff move some into it (the sports drinks seen in the public
sample sit in "General"); moving a product's section has its usual coupon and wholesale effect. The category named
`Diaper` holds adult incontinence products, so the tree places it under Home Healthcare; baby nappies currently sit
inside `Baby Care`, which gets an empty "Baby Diapers" subcategory.

**Admin console (preferred, no database credentials).** Categories → **Add starter categories** lists what each main
category would receive, then adds one main category per request and a closing step that orders them. Every change is
audited under the administrator. The button appears while the shop has no main category, and again while a started run
is unfinished; choosing it again carries on and adds nothing twice. The server refuses it (`409`) once finished or when
staff created their own main categories first, so a later click cannot bring back names staff changed or archived. The
shop updates at once.

**Command line.** `npm run db:categories:plan` is a read-only dry run; `-- --apply` makes the same changes in one run and
also marks the tree finished. It writes straight to the database, so the website can show the old hierarchy for up to 10
minutes (or until any category or product is saved in the admin).

Progress and the state of the shop before the first change are kept in `category_tree_seeds`, which the reversal uses.

## Rollback

- Hierarchy data: show any hidden main categories first (this restores the sections they hid), then
  `npm run db:categories:plan -- --rollback` (preview) and `-- --rollback --apply`. Categories the plan created are
  archived when empty. Subcategories and categories holding products, and main categories holding other sections, are
  kept and reported.
- Code: redeploy the previous website, then the previous API. Older code ignores every new field and collection. If a
  main category is hidden at that moment its sections stay hidden (the ordinary category switch shows them).
- Subcategory values left on products are harmless to older code and can stay.

## Limits and follow-ups

- To mark empty sections, the shoppers' hierarchy read groups the whole product catalogue. It is cached for 10 minutes
  but refreshed after every product save and website order: one bounded scan per refresh (3-second limit; if it fails,
  everything is offered). Watch it as the catalogue grows.

- The three levels are fixed. Turning an existing section into a subcategory means creating the subcategory, then moving
  its products (a deliberate section change, with its usual coupon and wholesale effect).
- Coupons and wholesale access are still chosen by section, not by main category or subcategory.
- The catalogue import and export have no subcategory column.
- Category subcategory pages are not suggested in search autocomplete.
- Owner decisions (1 December): the seven main categories follow the reference, Medicines included; Arabic names are
  translations of the English ones; pictures are added by staff in the admin; hiding a main category hides its sections'
  products. The translations have not been read by a native speaker.
- The browse page's rail switches what is browsed rather than opening the product list.
- Main category banners and icons must be supplied by the owner; no third-party artwork is used.
- Reversing the starter hierarchy is command-line only; in the admin, categories can be edited, hidden or archived.

## Verification

See the 1 December entry in `MIGRATION_STATUS.md`. Regression coverage: `tests/taxonomy.test.ts`,
`tests/taxonomy-integration.test.ts` (legacy records, pair validation, unchanged coupon scope, hide and restore, ordering,
pictures, bulk placement, starter tree dry run, idempotency, admin steps, its refusals and rollback) and `tests/e2e/category-hierarchy.spec.ts`.
