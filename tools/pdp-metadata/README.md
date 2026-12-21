# PDP metadata generator

Generates a [bulk metadata](https://www.aem.live/docs/bulk-metadata) sheet so product detail pages
carry title, description, Open Graph tags and JSON-LD in the server-rendered `<head>`
(Google Merchant Center and social crawlers do not run JavaScript).

Dependency-free; needs Node 18+. Not served (`tools/pdp-metadata/**` is in `.hlxignore`).

## What it covers

One row per PDP: the 58 configurable and simple products in `demo/seed/catalog/catalog-source.csv`
(variants share their parent's page). URLs use the same shape as `getProductLink()` in
`scripts/commerce.js`: `/products/{url_key}/{sku}`, lowercased, where the SKU carries the sync's `skuPrefix` from `demo/seed/settings.json` (e.g. `/products/casa-dorada-blend/frs-fre-cof-cd`).

## Run

```bash
cd tools/pdp-metadata
node pdp-metadata.js [--config=<path-or-url>] [--origin=<site origin>] [--out=metadata.json]
```

- Reads the ACO endpoint and `headers.all`/`headers.cs` from the repo's `config.json` (`public.default`).
- Queries ACO read-only for each SKU (`meta_title`, `meta_description`, `meta_keyword`, price, images, variants).
  If a SKU is missing from ACO, it falls back to the seed sheet name and short description and warns; it also warns about SKUs with no ACO price.
- Default `og:url` origin is the `main` `.aem.live` site; pass `--origin` for the production domain.
- Prices and images come from ACO (guest price book, AEM Assets URLs).
- Keywords are empty where ACO has no `metaKeyword`; nothing is invented.
  image sync so they point at this site's images.

`npm test` at the repo root checks that `metadata.json` covers every PDP URL.

## Apply (needs approval; not done by this tool)

1. Review `metadata.json`.
2. Upload it to the content source as the site's `metadata.json` (DA):
   ```bash
   curl -X POST 'https://admin.da.live/source/AdobeDevXSC/frescopa-commerce/metadata.json' \
     --header 'Authorization: Bearer <IMS token>' --form 'data=@metadata.json'
   ```
   Do not overwrite an existing site `metadata.json` without merging its rows.
3. Preview and publish `/metadata.json`, then verify a PDP's `<head>` with `curl`.
