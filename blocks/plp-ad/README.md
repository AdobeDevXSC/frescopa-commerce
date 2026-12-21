# PLP Ad Block

## Overview

The PLP Ad block injects an advertisement tile, with an image and text, into the product list of any page that has a `product-list-page` block. Each ad takes the place of one product slot. The product that was in that slot, and every product after it, moves down one place, so no product is hidden or replaced. Positions count tiles rather than columns, so an ad stays in the same slot whether the grid shows 2, 3 or 4 products per row.

There is no separate button: the whole tile is the link.

The authored block is configuration only. It hides itself, and the ad appears inside the product grid.

## Integration

### Block Configuration

Add the block to the same page as the `product-list-page` block (before or after it). Each row is a key in the first column and a value in the second.

| Configuration Key | Type | Default | Description | Required | Side Effects |
|-------------------|------|---------|-------------|----------|--------------|
| `positions` | string | none | Final slot(s) the ad takes in the grid, counted from 1. Comma separated, for example `3, 9`. | Yes | The ad is placed at each position; a position past the end of the page's products is skipped |
| `image` | image | none | Picture shown behind the text | No | Without an image the tile uses a solid color from `theme` |
| `headline` | string | none | Large heading on the tile | No | |
| `text` | string | none | Supporting line under the headline | No | |
| `link` | link | none | Where the ad goes when clicked | No | The whole tile is the link: clicking the image or text goes to this URL, and hovering zooms the image slightly |
| `theme` | string | `crema` | Tile color: `crema`, `amber`, `roast`, `teal` or `coral` | No | Sets the background and text color; with an image, the image covers the background and a dark fade is added for white text |

### Themes

| Theme | Background | Text |
|-------|------------|------|
| `crema` (default) | Warm tan | Dark brown |
| `amber` | Golden yellow | Dark brown |
| `teal` | Teal | Crema |
| `coral` | Coral | Dark roast |
| `roast` | Dark brown | Crema |

### Example

| plp-ad | |
|--------|---|
| positions | 3, 9 |
| image | (picture) |
| headline | Gifts for every ritual |
| text | Beautifully wrapped coffee, tea and gear, ready to give. |
| link | /gifts |
| theme | crema |

### Using more than one ad

Add one `plp-ad` block per ad. Each block has its own positions, image and text. Give each block different positions; if two blocks claim the same slot, one of them lands in the wrong place.

### Authoring

Authoring is done in DA by adding the table above to the page. (The v2 `add_plp_ad.mjs` helper is not part of this repo.)


## Behavior Patterns

### Placement

- Ads are placed in ascending position order, so the position you author is the ad's final slot in the grid
- If the page has fewer products than the position needs, the ad is left out
- Ads apply per page of results: position 3 is the third tile on every page of results

### Re-rendering

- When the shopper sorts, filters or changes pages, the product list re-renders and the ads are put back in their slots automatically
- Ads are not products and do not appear in result counts, facets or analytics

### Responsive layout

- The product grid fits as many tiles as it can (minimum 210px each) and uses 2 columns on phones
- An ad always takes one tile, whatever the number of columns

## Troubleshooting

- **The ad does not appear:** Confirm the page has a `product-list-page` block and the `positions` row has a number. In the browser console, `document.querySelectorAll('.plp-ad-card').length` shows how many ads were placed
- **The ad is in the wrong place:** Check for another `plp-ad` block on the page using the same position
- **Text is hard to read:** Use an image with a darker lower half, or switch to a solid `theme`
- **An old image still shows after replacing it:** Browser and CDN caching; add a version to the image link, for example `?v=2`, or hard-reload
