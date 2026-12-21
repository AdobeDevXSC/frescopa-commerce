# Demo catalog: DA structured content to Adobe Commerce Optimizer

(Markdown is not served by EDS; this guide lives in the repo only.)

## What the catalog is

- **Products** are DA (da.live) structured-content documents under `/products`, each using the `aco-product` schema (`demo/schema/aco-product.schema.json`). Authors edit them in the DA form editor.
- **Demo-wide settings** live in one sheet at `/commerce/settings` (locale, SKU prefix, price books, attribute metadata, shoppers).
- A local Node CLI (`demo/`) validates both and syncs them to ACO with `@adobe-commerce/aco-ts-sdk`.
- The minimum a product needs: `sku`, `name`, `urlKey`, `status` (ENABLED or DISABLED). `source.locale` comes from settings. Each product also needs at least one price.

## One-time template setup (site owner)

1. Create a `/products` folder in the DA site.
2. Add an org config entry at `https://da.live/config#/<org>/`: key `editor.path`, value `/<org>/<site>/products=https://da.live/form#`. This opens documents in `/products` in the form editor.
3. Create a schema named `aco-product` at `https://da.live/apps/schema` by pasting the contents of `demo/schema/aco-product.schema.json`.
4. Keep `/products/` out of the sitemap: add a bulk metadata row (path `/products/**`, `robots` = `noindex`).
5. Create the `/commerce/settings` sheet (see below), or run `npm run seed:push` to create the seed content.

## Settings sheet (`/commerce/settings`)

Multi-sheet with these tabs (a single plain sheet is read as the `settings` tab).

| Tab | Columns | Notes |
| --- | --- | --- |
| `settings` | `key`, `value` | Keys: `locale` (default `en-US`), `skuPrefix` (prepended to every SKU at sync, so demos on a shared tenant do not collide), `catalogViewId`, `defaultPriceBookId` (defaults to the first price book), `customer`, `label`, `demoId`. Other keys are kept as-is. |
| `price-books` | `priceBookId`, `name`, `currency`, `shopperGroup`, `derivedFrom`, `adjustPercent` | `currency` defaults to USD. `derivedFrom` + `adjustPercent` computes a book from another one (14.99 at -15 gives 12.74). A price set explicitly on the product wins over a derived one. `shopperGroup` ties the book to a customer group for segment pricing. |
| `metadata` | `code`, `label`, `dataType`, `filterable`, `searchable`, `sortable`, `visibleIn` | One row per ACO attribute. `dataType` defaults to TEXT. Booleans accept `true`, `yes`, `y`, `1`, `x`. `visibleIn` is a comma list (default `PRODUCT_DETAIL,PRODUCT_LISTING,SEARCH_RESULTS`). Every attribute code used on a product (or option) must have a row; add `brand` and `category` rows to make them filterable. The seed also defines `collection`, `size`, `grind`, `pack` and `color` (filterable) and `badge` (not filterable, used by listing badges). |
| `shoppers` | `email`, `name`, `group` | Demo shoppers and their segment (matches `shopperGroup`). |

## Editing products

Open a document under `/products` in the form editor: fill in sku, name, urlKey (lowercase, digits, hyphens; the storefront builds `/products/{urlKey}/{sku}` from it, and it is sent to ACO as `slug`), status, category, brand, descriptions, `visibleIn` (CATALOG_AND_SEARCH, CATALOG, SEARCH, HIDDEN), images (https URLs; the first image becomes BASE, SMALL, THUMBNAIL), prices (one per price book id) and extra attributes (code + value). SKUs and URL keys must be unique across the catalog. Save, then run `npm run validate`.

## Configurable products (options and variants)

A product document can describe a configurable product: add `options[]` and `variants[]` to the same document. The sync expands it into one ACO parent plus one child product per variant.

- `options[]`: `{code, label, type, values[]}`. `type` is `CONFIGURABLE` or `SWATCH`; each value is `{id, label, colorHex?}` (SWATCH values need `colorHex`). Every option `code` needs a row in the `metadata` tab (for example `size`, `grind`, `pack`, `color`).
- `variants[]`: `{sku, name, urlKey, status, optionValues, images[], prices[], attributes[]}`. `optionValues` maps each option code to a value id (`{"size": "12", "grind": "wb"}`). Variant SKUs and URL keys are unique across the whole catalog, and each option combination is used once.
- **Prices go on the variants.** `prices` is required only when there are no variants, and a configurable product with its own `prices` fails validation (ACO configurable parents carry no price). `member` is still derived from `guest` per variant.
- **Parent** (`FRS-<sku>`): gets `configurations[]` (`attributeCode`, `label`, `type`, `defaultVariantReferenceId` = first value, `values[]` with `variantReferenceId` and `colorHex`). `variantReferenceId` is `<parentSku>-<code>-<valueId>` (no SKU prefix).
- **Children** (`FRS-<variant sku>`): carry `attributes[{code, values:[value label], variantReferenceId}]` for each option and `links: [{type: "VARIANT_OF", sku: "FRS-<parent sku>"}]`. They inherit the parent's `brand`, `category`, `description`, `shortDescription`, `visibleIn` and `images` when the variant omits them.
- **State, reset and verify** work on the emitted products, so each parent and child has its own hash. `verify` expects parents and simple products as search hits and checks each variant's price per price book through `ComplexProductView.variants` (that query is not yet exercised against a live tenant).
- **DA round trip:** `seed:push` writes the nested `options`/`variants` as linked blocks in the structured-content HTML and they read back intact, except that DA turns numeric-looking strings (`"12"`) into numbers; the loader converts option value ids back to strings (`normalizeProduct`). The form editor cannot render the free-keyed `optionValues` object well, so edit variants in the JSON seed or the HTML document directly.

To try it without touching the seed, point any command at another directory: `npm run sync -- --source=local --seed-dir=test/fixtures/configurable --dry-run` lists the parent (`configurable: size×2, grind×2`) and its children (`VARIANT_OF <parent>`).

### Categories

`category` is a fixed list in the schema enum (`demo/schema/aco-product.schema.json`, the only place to edit): Coffee, Tea, Drinkware, Equipment, Pantry & Treats, Gifts. The family mapping (COF/RSV/ORG → Coffee, TEA → Tea, DRK → Drinkware, EQP/GRD/ESP/SSB/STV/SCL/BAT/ACC/STG → Equipment, PAN → Pantry & Treats, GFT → Gifts) is a proposal awaiting approval. The previous values (Coffee Machines, Bagged Coffee, Coffee Pods, Bundles, Accessories) stay in the enum only until the current seed products are replaced.

## ACO prerequisites

- An OAuth Server-to-Server credential in Adobe Developer Console with the **Adobe Commerce Optimizer Ingestion** API added.
- Tenant id, region and environment, from the instance access URLs in Commerce Cloud Manager: `https://{region}[-sandbox].api.commerce.adobe.com/{tenantId}/v1/catalog`.
- A catalog view created in the ACO UI. Put its id in the `catalogViewId` setting (needed by `verify` and the storefront).

## Environment (`demo/.env`)

Copy `demo/.env.example` to `demo/.env` and fill it in (ACO credentials and tenant, `DA_ORG`, `DA_SITE`, `DA_TOKEN`). Never commit `.env`.

## Commands

Run from `demo/`.

| Command | What it does | Flags |
| --- | --- | --- |
| `npm run validate` | Schema and cross-document checks (duplicate SKUs/URL keys, unknown price books or attributes) | `--source=local\|da`, `--seed-dir=<dir>` (with local) |
| `npm run sync` | Push attribute metadata, price books, products and prices to ACO, in that order; only changes are sent | `--source=local\|da`, `--dry-run` (no ACO calls, credentials optional), `--prune` (delete demo SKUs, prices, books and attributes that disappeared), `--force` (resend everything), `--locales=en-US,es-US` (default: base locale only), `--as-of=YYYY-MM-DD` (date used to decide active sales, default today), `--debug` |
| `npm run verify` | Query the storefront GraphQL per price book and check every searchable demo SKU and its price | `--source=local\|da`, `--view=<catalogViewId>` (default: settings) |
| `npm run reset` | Delete this demo's prices and products (only SKUs starting with `skuPrefix`) | `--yes` (required), `--all` (also price books and attributes), `--dry-run`, `--source=local\|da` |
| `npm run delete-skus` | Delete explicit SKUs (their prices in every price book, then the products). Dry run unless `--yes`. Default SKUs: the retired B2B `FRS-TMP-GRD-CB`, `FRS-BRW-BAT-12` | `--skus=FRS-A,FRS-B`, `--locales=en-US,es-US`, `--yes`, `--source=local\|da` |
| `npm run catalog:master -- <products.csv>` | Rebuild `seed/catalog/products-master.csv` (non-B2B rows, used columns only) from the full product master | |
| `npm run seed:push` | Write `demo/seed` into DA (skips documents that already exist) | `--dry-run`, `--overwrite` (replace existing docs), `--only=slug1,slug2` |
| `npm run catalog:import` | Regenerate `demo/seed/products` from `seed/catalog/catalog-source.csv` + `image-urls.json` (replaces the removed `seed:from-live`) | `--placeholder-images`, `--allow-missing-prices`, `--dry-run`, `--out=<dir>` |
| `npm test` / `npm run lint` | Unit tests (node:test) / ESLint for the demo tooling | |

`--source=local` reads `demo/seed` (or `--seed-dir=<dir>`); the default reads DA. Last-synced hashes are kept in `demo/.state/<tenant>.json` (gitignored); delete it or use `--force` to resend everything.

## Product master (`seed/catalog/products-master.csv`)

The product master (`products.csv`: SKU x locale en_US and es_US) is the source of descriptions, badges, featured flags, filter attributes, sale prices and Spanish text. B2B rows (`b2b_only=true`, so `TMP-GRD-CB` and `BRW-BAT-12`) and the small-business and enterprise price columns are not committed. `npm run catalog:source` merges it into `catalog-source.csv` (descriptions, badge, featured), then `npm run catalog:import` writes the seed. The committed seed has 148 SKUs (23 configurable, 90 variants, 35 simple).

**Attributes.** `roast_level`, `origin_country`, `origin_region`, `flavor_notes`, `flavor_profile`, `coffee_type`, `process`, `certifications`, `brew_method`, `caffeine_level`, `tea_type`, `equipment_type`, `badge`, `is_featured`, `is_new`, `is_best_seller`, `on_sale`. Pipe-delimited cells become multi-value attributes (`schema Attribute.values`). Booleans are the text `true`/`false`. All are filterable; the descriptive ones are also searchable (`seed/settings.json` › metadata).

**Sales.** `price_sale`, `sale_start`, `sale_end`, `discount_pct` land on the guest price. ACO prices have no dates, so `sync` turns the sale into a discount (`seasonal_sale`, whose `price` is the sale price; ACO treats a discount `price` as the final price) only when the sync date is inside the window; a sync outside it sends the plain price and removes the discount. Run `sync` on or after the start date and again after the end date (`--as-of` previews another date). The member book stays guest x 0.85 on the regular price and never stacks with the sale: members get the lower of the member price and the sale price (a 15% sale equals the member price, a 20% sale beats it, a 10% sale loses to it).

**Spanish (es-US).** Product `localizations` hold the es_US name, descriptions, category, attributes and variant option labels. They are sent only with `--locales=en-US,es-US` (or a `locales` setting), which also adds es-US attribute metadata. Before sending, ACO needs an es-US catalog source/locale, a catalog view that serves it, and the storefront header `AC-Source-Locale: es-US` (see the PR for details). Option and attribute labels have no Spanish in the master and stay in English.

## Limits

Batches are capped at 100 items and 190 KB (ACO allows about 200 KB). The CLI paces requests to roughly 270 per minute, under ACO's 300 requests/min limit, and the ACO SDK retries 408/413/429/5xx responses. Ingestion is asynchronous: allow a few minutes before `verify`.

## Troubleshooting

- **DA 401/403**: `DA_TOKEN` is missing, expired or has no access to the site. Get a fresh IMS token and update `.env`.
- **ACO 401/403**: wrong client id/secret, or the Ingestion API is not on the credential; also check `ACO_TENANT_ID`, `ACO_REGION`, `ACO_ENVIRONMENT`.
- **Warning "catalogViewId is empty"**: create a catalog view in ACO and set `catalogViewId`. Validation still passes, but `verify` and the storefront need it.
- **"attribute ... has no row in settings > metadata"**: add the code to the `metadata` tab.
- **A product was skipped**: its document is not using the `aco-product` schema.
