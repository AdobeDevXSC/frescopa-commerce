# Enrichment block

Injects authored fragments into commerce pages (category listing or product detail) at a chosen position. Fragments live under `/enrichment/` and are matched through the `enrichment` query index.

## Placing the block on a page

Key-value block with two optional rows:

| enrichment | |
|---|---|
| type | `category` or `product` |
| position | position value, e.g. `1` |

- `category`: matches the `urlpath` of the page's `product-list-page` block (`data-urlpath`).
- `product`: matches the SKU from the product URL.
- `position`: matched against the fragment's positions.

The block removes its own wrapper after running. If nothing matches it renders nothing.

## Enrichment fragment metadata

Each page under `/enrichment/` carries metadata (comma-separated values; the index turns them into JSON arrays):

| Metadata | Index property | Example |
|---|---|---|
| `enrichment-products` | `products` | `SKU-1,SKU-2` |
| `enrichment-categories` | `categories` | `coffee/beans` |
| `enrichment-positions` | `positions` | `1,4` |

A fragment matches when every filter the block applies (product or category, plus position if set) appears in the fragment's list. A fragment with one section replaces the block in place (section classes are copied); several sections are inserted after the block's section.

## Index

Definition (`enrichment-index.yaml`) must be applied through the AEM config service (tools.aem.live Index config, or `admin.hlx.page/config`), since `helix-query.yaml` is retired. Target: `/enrichment/enrichment.json`.
