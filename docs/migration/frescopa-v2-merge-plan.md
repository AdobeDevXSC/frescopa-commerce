# Frescopa merge: analysis and delegation plan

Prepared 2026-12-17 for delegation to Sonnet sub-agents. Each work package (WP) in §5 is self-contained: an agent can execute it from its WP text plus §4 (shared rules).

- **Target repo:** `AdobeDevXSC/frescopa-commerce` ("fc"), `main` at `16dd859`. Local checkout: `/Users/lamont/Workspace/frescopa-commerce`. Live: https://main--frescopa-commerce--adobedevxsc.aem.live/
- **Source repo:** `jmaurer1686/frescopa-v2` ("v2"), last commit 2026-12-03. Live: https://main--frescopa-v2--jmaurer1686.aem.live/
- **New catalog input:** `frescopa_complete_168_sku_images.zip`, containing `sku_image_manifest.csv`, `QA_README.txt` and `images_by_sku/*.png` (168 PNGs, 1024×1024).

---

## 1. Decisions (user-confirmed)

| # | Decision |
|---|---|
| D1 | Keep fc's **Document Authoring (DA)** setup. Universal Editor artefacts from v2 are not ported. |
| D2 | **No buy flow.** No cart, mini-cart, checkout, orders, returns, payments, wishlist, gift options, seller-assisted buying, or Adobe auth/account drop-ins. |
| D3 | Login and VIP pricing use fc demo accounts (PR #16, merged). `scripts/account.js` maps a `member` session to the `member` price book and everyone else to `guest`. |
| D4 | Product JSON lives in `demo/seed/products/` (validated by `demo/schema/aco-product.schema.json`). No new `/aco` folder. |
| D5 | The new catalog **replaces** the 19 existing products. |
| D6 | **B2B is excluded** (18 `FRE-B2B-*` SKUs). |
| D7 | The AI-generated images are **accepted for the demo**, although the manifest marks them all `REVIEW`. |
| D8 | Missing `products.csv` is an **open item** (§6). |

---

## 2. Analysis

### 2.1 Repository relationship

- The repos share no git history, so a git merge is impossible; work is ported.
- v2 is the Adobe commerce storefront template v11, with 1,334 files added relative to fc. It is configured for Universal Editor and has the full drop-in set.
- fc is the plain EDS starter plus browse-only ACO drop-ins and the custom D1 design. It adds the demo catalog toolkit (`demo/`), PWA, consent scripts, and the importer and migration docs.
- **Shared drop-in versions are already identical:** product-discovery 3.1.2, pdp 3.3.2, recommendations 4.0.4, tools 2.1.0, auth 4.1.0, cart 3.4.0, wishlist 3.5.0. **No drop-in upgrade is needed** for the browse features.
- v2's config points at ACO tenant `QrfgtqmB84aohQct13GaFX`, with no `commerce-core-endpoint`. A guest-cart mutation there returns `tenant_not_found`, so v2's buy flow doesn't work live either.

### 2.2 New catalog (excluding B2B)

**150 SKUs**, derived by SKU-prefix nesting:

- **23 configurable parents** with **90 variants**: COF 8, TEA 6, RSV 3, ORG 2, DRK 2, EQP 2.
- **37 simple products.**
- **72 distinct images:** 60 parent or simple images, plus 12 colour variants that have their own image. Coffee and tea variants reuse the parent's image.

The first SKU segment is the **brand**: `FRE` = Frescopa, `BRW` = Brewlane, `TMP` = Tamperline, `KTL` = Kettlewright, `STW` = Stowaway. The second segment is the **family**.

**Variant suffixes and the options they map to:**

| Suffix | Axes |
|---|---|
| `12-WB`, `12-DR`, `2LB-WB`, `2LB-DR`, `5LB-WB`, `5LB-DR`, `10-WB`, `10-DR`, `12-ES`, `2LB-ES` | size (12 oz, 2 lb, 5 lb, 10 oz) × grind (WB = Whole bean, DR = Drip, ES = Espresso) |
| `20`, `50`, `100` | tea pack count |
| `1OZ`, `2OZ`, `4OZ` | tea weight |
| `CRM`, `SLT`, `SGE`, `BLK`, `FOR`, `SND`, `MBK`, `BST`, `WHT`, `SLV` | colour: Cream, Slate, Sage, Black, Forest, Sand, Matte Black, Brushed Steel, White, Silver |

**Manifest columns:** `sku, name, source_image_filename, sku_image_file, source_image_url, image_subject, status, sha256`.

- `source_image_url` uses a placeholder domain (`assets.frescopa.example`) and is not usable.
- There are **no prices, descriptions or categories**.

### 2.3 fc catalog toolkit (`demo/`)

Requires Node 20+. Run from `demo/`.

| Command | What it does |
|---|---|
| `npm run validate -- [--source=da\|local]` | Checks the schema plus cross-document rules. |
| `npm run sync -- [--source] [--dry-run] [--prune] [--force]` | Pushes metadata, price books, products and prices with `@adobe-commerce/aco-ts-sdk`. State is kept in `demo/.state/<tenant>.json` (gitignored). |
| `npm run verify` | Runs GraphQL `productSearch` against each price book. |
| `npm run reset -- --yes [--all]` | Deletes products and prices; `--all` also deletes price books and metadata. |
| `npm run seed:push` | Writes local seed files to DA as structured-content HTML and a settings sheet. |
| `npm run seed:from-live` | Legacy importer. Not usable for the new catalog. |
| `npm test` / `npm run lint` | Unit tests and lint for the toolkit. |

**`lib/mapping.mjs`:**

- `toFeedProduct()` (line 14): adds the SKU prefix, maps `urlKey` to ACO `slug`, maps `brand`, `category` and `attributes[]` to ACO attributes, and maps images to roles.
- `toFeedPrices()` (line 46): writes explicit prices plus derived ones. `member` is derived from `guest` at −15%, per `seed/settings.json`.

**Schema (`aco-product.schema.json`):**

- Required fields: `sku, name, urlKey, status`. `prices` needs at least 1 entry.
- `category` enum: Coffee Machines, Bagged Coffee, Coffee Pods, Tea, Bundles, Accessories.
- Image roles: BASE, SMALL, THUMBNAIL, SWATCH.
- **No variant or configurable-product support** anywhere in the schema, mapping, validate, sync or verify.

**`seed/settings.json`:**

- `skuPrefix=FRS-` is a demo namespace the sync adds to every SKU. **Keep it**; ACO SKUs will be `FRS-FRE-COF-CD`, and so on.
- `catalogViewId=623ecb6b-…`
- Price books: `guest`, and `member` (derived from guest at −15%).
- Metadata attributes: `brand`, `category` (both filterable).
- Shoppers: `member@example.com`, `buyer@example.com`.

**Images:** existing seed images are AEM Assets delivery URLs (`https://delivery-p149891-e1546481.adobeaemcloud.com/adobe/assets/urn:aaid:aem:…`). The toolkit has **no upload code**. The storefront renders them with `tryRenderAemAssetsImage()` (`config.json` has `commerce-assets-enabled: true`).

**Tests:** `demo/test/*.test.mjs` covers batching, catalog loading, mapping, settings, state and validation. Root `tests/account.test.mjs` runs with `npm test` at the repo root.

### 2.4 ACO Data Ingestion API (variants)

Source: https://raw.githubusercontent.com/AdobeDocs/commerce-services/main/static/rest/data-ingestion-schema-v1.yaml (`createProducts` examples around lines 1400–1560).

**Parent product:** `configurations[]`, each with:

- `attributeCode`, `label`, `type` (`SWATCH` or `CONFIGURABLE`), `defaultVariantReferenceId`
- `values[]` of `{variantReferenceId, label, colorHex? | imageUrl?}`

**Each variant:** a separate product with `attributes[]` of `{code, values:[…], variantReferenceId}`, plus `links: [{type: "VARIANT_OF", sku: <parentSku>}]`.

**Prices:**

- **Configurable parents cannot have prices.** Their price comes from the selected variant.
- Price books can be nested up to 3 levels. Prices support `regular`, `discounts[]` and tiers.

**Endpoints:**

- `/v1/catalog/products` (+ `/delete`, `/layers`)
- `/v1/catalog/products/metadata`
- `/v1/catalog/categories` (+ metadata)
- `/v1/catalog/price-books`
- `/v1/catalog/products/prices` (+ `/delete`)

**Limits:** 300 requests/min; at most 100 items per request (fc's `batch.mjs` already caps at 100 items / 190 KB).

**Metadata:** new filterable attributes (`size`, `grind`, `pack`, `color`) must be registered via product metadata before products are synced.

### 2.5 fc storefront

- **Product listing:** `blocks/product-list-page` already uses product-discovery `SearchResults`, `Facets`, `SortBy` and `Pagination`. It is effectively the same as v2's.
- **Product details:** `blocks/product-details` mounts `ProductOptions` (line ~224) and listens for option selection (~356). Its JSON-LD builder already queries ACO `variants(sku)` (~443–502).
- **PDP gap:** the PDP *can* render options and swatches once ACO data has configurations, but this is unverified because no seed product has options today. The D1 "colour variants" design in PR #13 is CSS for those swatches.
- **Product links:** `/products/{urlKey}/{sku}` (`scripts/commerce.js:658–684`).
- **VIP pricing:** `scripts/account.js` `priceBookFor()` (line 53) feeds `applySessionPriceBook()` → `scripts/scripts.js:225–232` → `scripts/initializers/index.js:108–140`, which sets the `AC-Price-Book-ID` header.
- **Old SKU references:**
  - `demo/bin/seed-from-live.mjs`: the FEATURED set
  - `docs/migration/page-inventory.md:45`
  - `docs/superpowers/plans/2026-11-05-demo-accounts.md:162`
  - `tools/importer/parsers/story-home-cards.js:13–16`, `cards-arch.js:13–18`
  - Plus DA content (homepage cards and story scenes), which can't be enumerated from git.

### 2.6 v2 feature inventory: port or exclude

| v2 item | Verdict | Reason and notes | Size |
|---|---|---|---|
| PLP badges (`product-list-page.js:101–116,175–205`) | **Port** | Badge from catalog `badge` attribute, then "Sale", then "Sold out". | S |
| PLP collapsible facets (`:221–250`) | **Port** | Keyboard-accessible; uses a MutationObserver. | S |
| PLP look: filter panel, cream cards, green prices, 4-up grid (commits `3bf8551`, `c057eb1`, `624a424`) | **Port, restyled in D1 tokens** | CSS only. | M |
| PLP wishlist/cart imports (`:9–13, 22–24`) | **Exclude** | D2. | — |
| `plp-ad` block (+ README) | **Port** | Promo tiles injected into the product grid by authored position. Depends on product-discovery DOM selectors. | S–M |
| `enrichment` block | **Port** | Loads fragments from `/enrichment/enrichment.json`, filtered by product SKU, category `urlpath` and position. Needs: drop `IS_UE`; an `enrichment` query index (v2 `default-query.yaml`); `/enrichment/**` content in DA. fc already exports `fetchIndex` and `getProductSku`. | M |
| `targeted-block` | **Rewrite** | v2 uses `@dropins/storefront-personalization`, which needs Commerce core customer segments, groups and cart rules. Rebuild as a local audience switch on the fc session (`member`, `guest`, `all`), re-rendered on sign-in and sign-out. | M |
| `xrayv2` + `xray/xray-data.json` | **Port** | Demo "X-ray" profile panel (Profile, Events, Offers, Architecture, Debug tabs). Reads a static JSON sheet and the drop-in event bus. Replace the persona (Jason Maurer) with the fc demo shopper and read it from the session where possible. | M |
| `accordion` | **Port** | Standalone. | S |
| `carousel` | **Port** | Imports `fetchPlaceholders` from `commerce.js`. Switch to `aem.js`, because fc loads `commerce.js` only on commerce pages. | M |
| `product-recommendations` changes | **Optional port** | Strip cart and wishlist actions; check the ACO recommendations endpoint. | M |
| `tools/pdp-metadata` | **Port (tooling)** | Generates a bulk-metadata sheet for server-side PDP metadata (SEO and social). Point it at the fc ACO config. | S–M |
| `commerce-mini-pdp` | **Exclude** | It is a cart-item editor used only by the cart and mini-cart. | — |
| Header mini-cart, wishlist, account menu, seller-assisted buying | **Exclude** | D2. Keep the D1 header and #16 sign-in links. Port v2 header search only if fc lacks search. | — |
| All `commerce-*` account, cart, checkout and order blocks, plus initializers `account`, `checkout`, `order`, `payment-services`, `personalization` | **Exclude** | D2. | — |
| `models/`, `component-*.json`, `scripts/ue.js`, `ue-utils.js`, husky, `merge-json-cli` | **Exclude** | D1. Strip any `moveInstrumentation` calls from ported blocks. | — |
| `scripts/delayed.js`, v2 `scripts.js` and `commerce.js` patterns | **Exclude** | Keep fc's `consented.js` / `consent-check.js` and its commerce-page-only loading. | — |
| `default-query.yaml` / `default-sitemap.yaml` / `sitemap-index.xml` | **Reference only** | Recreate only the `enrichment` index in fc's index configuration. | S |

**Must be preserved in fc:** blocks `story`, `reward`, `store-locator`; `sw.js` + `manifest.webmanifest`; consent scripts; `tools/importer`; `.migration`; `demo/`; D1 tokens in `styles/styles.css:13–81`.

### 2.7 Page inventory

From the v2 sitemap (63 URLs) versus the fc sitemap (8 URLs). The block scan was partial: 25 pages.

| v2 page | Blocks seen | In fc? |
|---|---|---|
| `/` | — | yes |
| `/coffee` | `plp-ad` | yes |
| `/tea` | — | yes |
| `/accessories` | `enrichment` | yes |
| `/drinkware`, `/equipment`, `/pantry-and-treats`, `/gifts` | — | **no** |
| `/collections`, `/apparel`, `/appliances` | `enrichment` | **no** |
| `/subscriptions` | `enrichment` | fc has `/subscription` |
| `/products/default` | `enrichment` | **no** (PDP template) |
| `/enrichment/category-banner` (+ others under `/enrichment/`) | fragment content | **no** |
| `/mini-cart`, `/empty-cart`, cart, checkout and account pages | — | **exclude** |

fc-only pages: `/machines`, `/subscription`, `/locations`, `/about-us`.

The new catalog families match v2's category pages: coffee, tea, drinkware, equipment, pantry-and-treats, gifts.

---

## 3. Target catalog model

**One JSON file per base product:** 23 configurable + 37 simple = **60 files** in `demo/seed/products/`. A configurable file holds its option definitions and an inline `variants[]` array. The sync expands it into the ACO parent and its children.

**Proposed family → category mapping** (replaces the schema enum; user can override):

| Families | Category | Page |
|---|---|---|
| COF, RSV, ORG | Coffee | `/coffee` |
| TEA | Tea | `/tea` |
| DRK | Drinkware | `/drinkware` |
| EQP, GRD, ESP, SSB, STV, SCL, BAT, ACC, STG | Equipment | `/equipment` |
| PAN | Pantry & Treats | `/pantry-and-treats` |
| GFT | Gifts | `/gifts` |

Keep a secondary `collection` attribute (`Reserve` for RSV, `Organic` for ORG).

**Attributes (filterable metadata):** `brand`, `category`, `collection`, `size`, `grind`, `pack`, `color`, and `badge` (used by the listing badges).

**Prices:** set `guest` on variants and simple products only. `member` stays derived at −15%. Parents get no price (ACO rule).

---

## 4. Shared rules for every sub-agent

Paste these into every WP prompt.

1. **Work only in a coding-session worktree** of `AdobeDevXSC/frescopa-commerce`. The repo is a configured project in the app (project `frescopa-commerce`). Never edit `/Users/lamont/Workspace/frescopa-commerce` directly.
2. **One branch and one PR per WP.** Branch `migrate/<wp-id>-<slug>` from latest `main`. Never push to or merge `main`; the coordinator merges.
3. **Read before you write:** `AGENTS.md`, `docs/migration/PROMPT.md`, and each block's existing JS and CSS. Follow the conventions:
   - Block CSS is scoped to `.blockname` and uses D1 tokens from `styles/styles.css:13–81` (`--roast`, `--crema`, `--amber`, `--teal`, …; Hanken Grotesk / Bodoni Moda).
   - No `!important`, no inline scripts or styles, no frameworks, no new runtime dependencies.
   - Cross-block imports are allowed only for `fragment/fragment.js`.
4. **Never** add cart, checkout, wishlist, account, auth or personalization drop-ins or initializers, or Universal Editor files and `moveInstrumentation` calls.
5. **v2 source** is read-only reference: clone `jmaurer1686/frescopa-v2` to a temp directory.
6. **Validate before the PR:**
   - `npm run lint` at the repo root and `npm test`.
   - For `demo/` changes: `cd demo && npm test && npm run lint && npm run validate -- --source=local`.
   - For UI changes: check the branch preview `https://<branch>--frescopa-commerce--adobedevxsc.aem.page/<path>` at 1440 px and 390 px.
7. **Performance:** mobile Lighthouse performance ≥ 90, accessibility ≥ 95, CLS ≈ 0. Respect `prefers-reduced-motion`.
8. **PR description:** what changed, preview URLs, lint and test output, screenshots for UI, and open questions. **No** agent-assessment block.
9. **Don't invent product facts.** Anything not in the provided data is marked as a placeholder.
10. **ACO writes (sync, reset) and DA writes (seed:push, content) need explicit coordinator approval** and credentials in `demo/.env` supplied by the user. By default, run only `--dry-run`.

---

## 5. Work packages

**Legend.** Deps = must be merged first. Human = needs user input or credentials. Size: S < ½ day, M ≈ 1 day, L > 1 day (agent-time equivalents).

### Wave 1: no dependencies (run in parallel)

#### WP-01 · Catalog source sheet

- **Size:** S. **Deps:** none.
- **Goal:** turn the manifest into a fillable, machine-readable source sheet that replaces the missing `products.csv`.
- **Inputs:** `sku_image_manifest.csv` (committed at `demo/seed/catalog/sku_image_manifest.csv`).
- **Steps:**
  1. Write `demo/bin/build-catalog-source.mjs`. It parses the manifest, drops `FRE-B2B-*`, and derives:
     - `parent_sku` by SKU-prefix nesting, and `type` (`configurable`, `variant` or `simple`)
     - `brand` (from the prefix map in §2.2) and `family`
     - `category` and `collection` (from the §3 mapping)
     - option axes `size`, `grind`, `pack` and `color`, plus `color_hex` (from the suffix tables in §2.2), and `option_label`
     - `url_key` (slugified name)
     - `image_file`, `image_subject`
     - **blank** columns: `guest_price`, `short_description`, `description`, `featured`, `badge`
  2. Write the result to `demo/seed/catalog/catalog-source.csv`: 150 rows, UTF-8, header row.
  3. Add unit tests for suffix parsing and nesting in `demo/test/`.
- **Acceptance:** 150 rows; 23 configurable, 90 variant and 37 simple; every variant's `parent_sku` exists; no B2B rows; tests pass.

#### WP-02 · Configurable products in the toolkit

- **Size:** L. **Deps:** none.
- **Goal:** `demo/` can model, validate, sync, verify and reset configurable products with variants.
- **Steps:**
  1. **Schema.** Extend `aco-product.schema.json`:
     - Optional `options[]`: `{code, label, type: SWATCH|CONFIGURABLE, values:[{id, label, colorHex?}]}`.
     - Optional `variants[]`: `{sku, name, urlKey, optionValues:{<code>: <id>}, images[], prices[], attributes[], status}`.
     - Make `prices` required only when `variants` is absent.
     - Replace the `category` enum with the §3 list.
  2. **Mapping.** In `lib/mapping.mjs`, expand a configurable doc into:
     - a parent with `configurations[]` (the §2.4 shape) and `variantReferenceId = <parentSku>-<code>-<id>`;
     - children with `attributes[{code, values, variantReferenceId}]` and `links:[{type:"VARIANT_OF", sku: prefixed(parent)}]`, inheriting the parent's brand, category and description when they're absent.
     - `toFeedPrices` skips parents and emits prices for each variant, including the derived member price.
  3. **Validate** (`lib/validate.mjs`): unique variant SKUs across the catalog; every option value used exactly once per combination; each `optionValues` key exists in `options`.
  4. **Sync, verify and reset** handle the expanded SKUs. State hashes are kept per emitted product. `verify` checks a variant price per price book.
  5. **`seed-push` / DA round-trip:** make sure nested `options` and `variants` survive the structured-content HTML conversion (`bin/seed-push.mjs`, `lib/catalog.mjs`). If DA structured content can't nest, store variants as a JSON string field and document it.
  6. **Metadata:** add `collection`, `size`, `grind`, `pack`, `color` and `badge` to the `seed/settings.json` metadata sheet (filterable; `badge` is not filterable).
  7. **Tests and docs:** mapping tests for a 2-axis coffee product and a colour-swatch product. Update `docs/demo/catalog.md`.
- **Acceptance:**
  - `npm test` and `npm run lint` pass.
  - `npm run sync -- --source=local --dry-run` prints a parent with `configurations` and children with `VARIANT_OF` links.
  - Existing simple products are unaffected.

#### WP-03 · Image preparation and upload

- **Size:** M. **Deps:** none. **Human:** AEM Assets credentials, or approval of the fallback.
- **Goal:** host the 72 distinct images at stable HTTPS URLs that `tryRenderAemAssetsImage()` can render.
- **Steps:**
  1. Dedupe by `source_image_filename` (72 files).
  2. Preferred route: upload to AEM Assets environment `p127526-e1367718` (user-directed; replaces `p149891-e1546481`), folder `/content/dam/frescopa/products/2026/`. Use `@adobe/aem-upload` or the direct binary upload API, then approve and publish for Dynamic Media OpenAPI delivery.
  3. Record `image_file → delivery URL (urn:aaid:aem:…)` in `demo/seed/catalog/image-urls.json`.
  4. **Fallback (needs coordinator approval):** WebP-optimise to ≤ 1200 px and host on the EDS media bus via DA. Note that `tryRenderAemAssetsImage` won't optimise non-AEM URLs.
- **Acceptance:** 72 entries, each URL returns HTTP 200 with an image content type, and labels come from `image_subject`. No credentials are committed.

#### WP-04 · Product listing enhancements

- **Size:** M. **Deps:** none.
- **Goal:** port v2's listing UX in the D1 style.
- **Source:** v2 `blocks/product-list-page/product-list-page.{js,css}` (badges at lines 101–116 and 175–205; facets at 221–250; commits `3bf8551`, `c057eb1`, `624a424`).
- **Steps:**
  - Add the badge logic (`badge` attribute, then Sale, then Sold out), rendered outside the image link.
  - Add collapsible, keyboard-accessible facets.
  - Add the filter-panel container styling, a 4-up desktop grid (2-up on mobile), cream cards and green prices, using D1 tokens only.
  - Do not import the wishlist or cart.
- **Acceptance:** `/coffee` and `/tea` previews show working facets and badges; keyboard toggling works; lint passes; screenshots at 1440 and 390 px.

#### WP-05 · Accordion and carousel blocks

- **Size:** M. **Deps:** none.
- **Steps:**
  - Copy v2 `blocks/accordion` and `blocks/carousel`.
  - Replace `fetchPlaceholders` from `commerce.js` with `aem.js` (or fc's placeholder helper), and remove any `moveInstrumentation` calls.
  - Restyle in D1.
  - Document the DA table structure in each block's README (rows and cells derived from `decorate()`).
  - Create a test page `/drafts/blocks/accordion-carousel` (coordinator approves the DA write).
- **Acceptance:** both blocks render from DA markup and are accessible (arrow keys and ARIA); lint passes.

#### WP-06 · Member-targeted content block

- **Size:** M. **Deps:** none.
- **Goal:** replace v2's personalization-backed `targeted-block` with a local audience switch.
- **Steps:**
  1. Create `blocks/targeted-block`. Config rows: `audience` (`member`, `guest` or `all`) and `fragment` (optional path); otherwise the last row's content is used.
  2. Read `getSession()` / `priceBookFor()` from `scripts/account.js`. Show the content only for a matching audience.
  3. Re-evaluate on the account's sign-in and sign-out event (`applySessionPriceBook` or the event emitted in `scripts/account.js`).
  4. Add unit tests in `tests/`.
- **Acceptance:** guest and member see different content on a test page; no personalization drop-in is imported; tests pass.

#### WP-07 · X-ray panel

- **Size:** M. **Deps:** none.
- **Steps:**
  - Copy v2 `blocks/xrayv2` and `xray/xray-data.json`.
  - Replace the persona with the fc demo shopper (Morgan Member, `member@example.com`), and show live session state (guest or member, active price book) from `scripts/account.js`.
  - Keep the data path configurable. The preferred home is a DA sheet at `/xray/xray-data.json`.
  - Restyle in D1, and make sure it loads lazily so it doesn't affect LCP.
- **Acceptance:** the panel opens on a test page, the Profile tab reflects sign-in state, and Lighthouse performance is unchanged (≥ 90).

#### WP-08 · Enrichment block and index

- **Size:** M. **Deps:** none (the content comes in WP-14).
- **Steps:**
  1. Copy v2 `blocks/enrichment`. Remove `IS_UE`; always remove the wrapper.
  2. Make sure the product-listing block exposes `data-urlpath`, or that `readBlockConfig().urlpath` works on fc.
  3. Add an `enrichment` query-index definition (target `/enrichment/enrichment.json`, include `/enrichment/**`, with the `products`, `categories` and `positions` properties from v2 `default-query.yaml`). Use whatever mechanism fc's DA/config-service setup uses, and document any step the user must do in the admin UI or API.
  4. Write a README describing enrichment-page metadata (products, categories, positions as JSON arrays).
- **Acceptance:** with one sample enrichment fragment on preview, a category page shows the fragment at its position; lint passes.

#### WP-09 · `plp-ad` block

- **Size:** S. **Deps:** none (run after WP-04 if both touch the listing CSS).
- **Steps:** port v2 `blocks/plp-ad` (JS, CSS, README). Check the grid selectors against fc's product-discovery output; it must survive re-renders, filtering and pagination. Restyle in D1.
- **Acceptance:** an ad tile appears at the authored position on `/coffee` preview and keeps that position after filtering.

### Wave 2: depends on Wave 1

#### WP-10 · Catalog data entry (user task)

- **Size:** S–M. **Deps:** WP-01. **Human.**
- **Steps:** the user fills `guest_price` for all 37 simple products and 90 variants. Descriptions, `featured` and `badge` are optional.
- **Optional agent assist:** draft `short_description` and `description` from `name` and `image_subject`, write `placeholder` in a `notes` column, and leave everything for user review. **Never invent prices.**
- **Acceptance:** no blank `guest_price` on variant or simple rows.

#### WP-11 · Catalog generator and seed replacement

- **Size:** M. **Deps:** WP-01, WP-02, WP-03 (URLs). Can run with a `--placeholder-images` flag until WP-03 is done.
- **Steps:**
  1. Write `demo/bin/import-catalog.mjs`. It reads `catalog-source.csv` and `image-urls.json` and writes **60** files to `demo/seed/products/<url_key>.json` in the WP-02 schema. Configurable products get `options` and `variants`; colour values get `colorHex` and their own variant image (BASE) plus SWATCH.
  2. Delete the 19 old product files.
  3. Update `seed-from-live.mjs` to say it's legacy, or remove it.
  4. Rows without a price fail with a clear report, unless `--allow-missing-prices` is passed (that writes `0` and lists the SKUs).
  5. Add tests.
- **Acceptance:** `npm run validate -- --source=local` passes; the dry-run sync shows 150 SKUs (23 parents + 90 variants + 37 simple); `git diff` removes the old 19.

### Wave 3: data goes live (coordinator-approved, needs credentials)

#### WP-12 · Retire old products and sync the new catalog

- **Size:** M. **Deps:** WP-10, WP-11. **Human:** ACO credentials in `demo/.env`, and approval.
- **Steps:**
  1. `npm run reset -- --yes --dry-run`, then a real reset of the old `FRS-` products (their SKUs come from state or the old seed).
  2. `npm run sync -- --source=local --dry-run`, then a real sync: metadata, then price books, then products, then prices.
  3. Wait for propagation, then `npm run verify` for `guest` and `member`.
  4. If DA is the source of truth, run `npm run seed:push -- --overwrite`.
- **Acceptance:** `verify` passes for both price books, and member prices are 15% below guest.

#### WP-13 · Category pages, PDP options and listing facets against live data

- **Size:** M. **Deps:** WP-12, WP-04.
- **Steps:**
  1. Point the `/coffee`, `/tea`, `/drinkware`, `/equipment`, `/pantry-and-treats` and `/gifts` listing blocks at the new categories. Create the missing pages in DA, with coordinator approval.
  2. Check the PDP for a coffee product (size × grind dropdowns; price changes per variant) and a mug (colour swatches use the D1 #13 styling; the image switches).
  3. Check that the listing facets include `size`, `grind`, `color`, `collection` and `brand`.
  4. Check prices as a guest and as `member@example.com`.
  5. Fix any rendering gaps in `blocks/product-details` and `scripts/initializers/pdp.js`.
- **Acceptance:** screenshots of each page as guest and as member; JSON-LD lists the variant offers.

#### WP-14 · Content migration from v2

- **Size:** L. **Deps:** WP-04 through WP-09, WP-13. **Human:** a DA token, and approval.
- **Steps:**
  1. For each v2 page in §2.7 marked "no" (except the excluded cart and account pages), fetch `https://main--frescopa-v2--jmaurer1686.aem.live/<path>.plain.html` and recreate it in DA at the same path, using fc blocks.
  2. Recreate the `/enrichment/**` fragments with the new SKUs and categories, and the `plp-ad` instances.
  3. Re-shoot or replace any v2 images that reference v2-only assets.
  4. Preview every page, then publish only after the user approves.
- **Acceptance:** a page-by-page table of v2 URL, fc preview URL and status, plus screenshots.

#### WP-15 · Homepage merchandising and old-SKU cleanup

- **Size:** S. **Deps:** WP-12.
- **Steps:**
  - Update the homepage cards, story scenes and featured products (in DA) to the new products.
  - Fix the old-SKU references listed in §2.5 (docs, importer parsers).
  - Set `featured: true` on 4–6 hero products (the user can override).
- **Acceptance:** no 404 product links from the homepage. `grep -r "CSM5125\|HBDR212\|POD311\|ACC558"` returns only historical docs.

#### WP-16 · Recommendations (optional)

- **Size:** M. **Deps:** WP-12.
- **Steps:** adapt v2's `product-recommendations` changes and remove cart and wishlist actions. Confirm the ACO recommendations units exist for the new catalog; if they don't, document what's needed.
- **Acceptance:** recommendations render on a PDP with no console errors, or the block is documented as blocked.

#### WP-17 · PDP metadata tool

- **Size:** S. **Deps:** WP-12.
- **Steps:** port `tools/pdp-metadata` and point it at fc's `config.json` ACO endpoint and headers. Generate a bulk-metadata JSON for the 150 SKUs and document how to apply it.
- **Acceptance:** the generated file covers every PDP URL.

### Wave 4: QA

#### WP-18 · End-to-end QA

- **Size:** M. **Deps:** everything merged.
- **Checks:**
  - `npm run lint`, `npm test` and `demo` tests.
  - PSI on `/`, `/coffee` and one PDP (mobile performance ≥ 90, accessibility ≥ 95).
  - Guest and member price walk-through.
  - Side-by-side comparison with v2 for each ported feature.
  - Broken-link crawl of the sitemap.
  - Console-error sweep.
- **Deliverable:** a QA report with screenshots, plus issues filed for the gaps.

### Dependency graph

```
WP-01 ──► WP-10 (user) ─┐
WP-02 ─────────────────┼─► WP-11 ─► WP-12 ─┬─► WP-13 ─┐
WP-03 ─────────────────┘                    ├─► WP-15  │
                                             ├─► WP-16  ├─► WP-14 ─► WP-18
                                             └─► WP-17  │
WP-04, WP-05, WP-06, WP-07, WP-08, WP-09 ───────────────┘
```

---

## 6. Open items and risks

| # | Item | Owner | Blocks |
|---|---|---|---|
| O1 | **`products.csv` missing.** Prices (guest), descriptions, featured and badges are needed. WP-01 produces the fillable sheet. | User | WP-10 → WP-12 |
| O2 | AEM Assets upload credentials and target folder, or approval of the media-bus fallback. | User | WP-03 |
| O3 | ACO credentials (`demo/.env`: tenant `3LDiXsPVdCxnS1spVKtGo3`, IMS client) and a DA token. | User | WP-12, WP-14 |
| O4 | Approve the family → category mapping in §3. | User | WP-01 |
| O5 | Images are AI-generated and flagged REVIEW (accepted for the demo per D7). Some may show wrong text. Spot-check during WP-13. | User | — |
| R1 | Nested `variants` in DA structured content may not round-trip; WP-02 has a JSON-string fallback. | WP-02 | — |
| R2 | The PDP option and swatch rendering for ACO configurables is untested in fc. | WP-13 | — |
| R3 | `plp-ad` and enrichment depend on product-discovery DOM selectors that may change with drop-in updates. | WP-09, WP-08 | — |
| R4 | ACO rate limit is 300 requests/min. 150 SKUs plus about 230 price records is fine with batching. | — | — |
| R5 | ~~`frescopa-commerce` not configured in the app~~ Resolved: the project is configured. | Coordinator | — |

---

## 7. How to dispatch

- **Coordinator (Opus):** owns merges, approvals for ACO and DA writes, and the human items O1–O4.
- **Workers:** one Sonnet coding session per WP, each with its own worktree from latest `main`.
- **Wave 1 (9 sessions in parallel):** WP-01…WP-09. Conflict watch: WP-04 and WP-09 both touch the product listing, so merge WP-04 first.
- **Wave 2:** WP-11, once WP-01, WP-02 and WP-03 are merged. WP-10 runs in parallel with the user.
- **Wave 3:** WP-12 (supervised), then WP-13, WP-15, WP-16 and WP-17 in parallel, then WP-14.
- **Wave 4:** WP-18.

**Kickoff prompt template for a WP worker:**

```
You are implementing work package <WP-ID> of the Frescopa merge plan.
Repository: AdobeDevXSC/frescopa-commerce (your worktree). Reference source (read-only): clone jmaurer1686/frescopa-v2 to /tmp.
<paste §4 Shared rules>
<paste the WP section verbatim>
Relevant background: <paste the §2 subsections the WP cites>
Deliver: a PR from migrate/<wp-id>-<slug> meeting the acceptance criteria. Report blockers instead of guessing; do not run non-dry-run ACO/DA writes without approval.
```
