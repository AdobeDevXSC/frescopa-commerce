# WP-16: Recommendations

**Status:** block code ready; rendering on a PDP is **blocked on ACO configuration** (no recommendation units exist).

## What changed

`blocks/product-recommendations` already matched v2 apart from fc's consent gating, so the only port work was removing the buy flow:

- Removed the `Footer` slot (add-to-cart button, "select options" button, wishlist toggle).
- Removed the `storefront-cart` and `storefront-wishlist` imports, the `wishlist` initializer import, `publishRecsItemAddToCartClick`, the `cart/data` listener and `cartSkus` request input, and the unused `.footer__wrapper` CSS.
- Product cards link to the product page via `getProductLink`. Buying happens on `https://frescopa.coffee/`.
- Still imports `storefront-recommendations` (approved drop-in) and `scripts/initializers/recommendations.js`.

## ACO check (read-only)

Queried the storefront GraphQL endpoint from `config.json` with the guest price book and view `623ecb6b-b628-4a50-bb01-ba9ce774d3c4`:

```graphql
recommendations(cartSkus: [], pageType: Product, currentSku: "FRS-BRW-EQP-FP") {
  results { unitId unitName typeId totalProducts }
  totalResults
}
```

`totalResults` is `0` for every `PageType` (`Product`, `CMS`, `Cart`, `Checkout`, `PageBuilder`). The catalog itself is fine (`productSearch` returns the `FRS-` SKUs), so the block has nothing to render.

## What is needed (not done; ACO config changes need approval)

1. In Adobe Commerce Optimizer, create at least one recommendation unit for the Frescopa view (for example a "More like this" / `viewed-viewed` unit for product pages) and enable it. Record its **unit ID**.
2. Enable the recommendations data flow for the environment (events from the storefront SDK feed the popularity-based types; `more-like-this` works from catalog data alone).
3. Place the block on a PDP template or page in DA:

   | product-recommendations | |
   |---|---|
   | recid | `<unit ID from step 1>` |

   On a PDP the SKU comes from the ACDL `productContext`, so `currentsku` is not needed. The page must also load commerce (`isCommercePage` already covers `product-recommendations`).
4. Verify on the preview: the list renders, no console errors, no `storefront-cart`/`wishlist` requests.

The block is not placed on any page in this PR, so nothing regresses until a unit exists.
