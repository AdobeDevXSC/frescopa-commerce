#!/usr/bin/env node
// Checks the storefront (Merchandising GraphQL) view of the tenant: every demo SKU is searchable and
// priced as expected in each price book.
import { acoConfig, graphqlEndpoint, parseArgs } from '../lib/config.mjs';
import { loadCatalog } from '../lib/catalog.mjs';
import { buildFeeds } from './sync.mjs';

const HELP = `Usage: npm run verify -- [--source=da|local] [--view=<catalogViewId>]
Needs ACO_TENANT_ID, ACO_REGION, ACO_ENVIRONMENT and a catalog view id (settings › catalogViewId or --view).`;

const QUERY = `query($page: Int!) { productSearch(phrase: "", page_size: 100, current_page: $page) {
  total_count page_info { total_pages }
  items { productView { sku name
    __typename
    ... on SimpleProductView { price { final { amount { value currency } } } } } } } }`;

const VARIANTS = `query($sku: String!, $cursor: String) { variants(sku: $sku, pageSize: 100, cursor: $cursor) {
  variants { product { sku ... on SimpleProductView { price { final { amount { value currency } } } } } } cursor } }`;

async function gql(endpoint, headers, query, variables) {
  const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ query, variables }) });
  const body = await res.json();
  if (!res.ok || !body.data) throw new Error(`GraphQL ${res.status}: ${JSON.stringify(body.errors || body).slice(0, 400)}`);
  return body.data;
}

async function search(endpoint, headers) {
  const found = new Map();
  const complex = [];
  for (let page = 1; page < 100; page += 1) {
    const data = await gql(endpoint, headers, QUERY, { page });
    const { items, page_info: info } = data.productSearch;
    items.forEach(({ productView: v }) => {
      found.set(v.sku, v.price?.final?.amount?.value);
      if (v.__typename === 'ComplexProductView') complex.push(v.sku);
    });
    if (page >= (info?.total_pages || 1)) break;
  }
  // Configurable parents have no price; each variant is checked instead.
  for (const sku of complex) {
    let cursor;
    do {
      const { variants } = await gql(endpoint, headers, VARIANTS, { sku, cursor });
      (variants?.variants || []).forEach(({ product: p }) => found.set(p.sku, p.price?.final?.amount?.value));
      cursor = variants?.cursor;
    } while (cursor);
  }
  return found;
}

async function main() {
  const args = parseArgs();
  if (args.help) { console.log(HELP); return; }
  const cfg = acoConfig();
  const catalog = await loadCatalog({ source: args.source, dir: args['seed-dir'] });
  const viewId = args.view || catalog.settings.catalogViewId;
  if (!viewId) throw new Error('No catalog view id. Create one in ACO, then set settings › catalogViewId (or pass --view=).');
  const endpoint = graphqlEndpoint(cfg);
  const feeds = buildFeeds(catalog);
  // Variants are returned inside their parent, so only parents and simple products are expected as search hits.
  const expected = feeds.products
    .filter((p) => p.value.status === 'ENABLED' && p.value.visibleIn.includes('SEARCH') && !p.value.links?.length)
    .map((p) => p.key);

  const variantSkus = new Set(feeds.products.filter((p) => p.value.links?.length).map((p) => p.key));

  let problems = 0;
  for (const book of catalog.priceBooks) {
    const found = await search(endpoint, {
      'AC-View-ID': viewId, 'AC-Price-Book-ID': book.priceBookId, 'AC-Source-Locale': catalog.settings.locale,
    });
    const finalPrice = ({ regular, discounts }) => Math.round((regular - (discounts?.[0]?.price || 0)) * 100) / 100;
    const bookPrices = feeds.prices.filter((p) => p.value.priceBookId === book.priceBookId);
    const want = new Map(bookPrices.map((p) => [p.value.sku, finalPrice(p.value)]));
    const missing = expected.filter((sku) => !found.has(sku));
    const missingVariants = [...want.keys()].filter((sku) => variantSkus.has(sku) && !found.has(sku));
    const wrong = [...want].filter(([sku, price]) => found.has(sku) && found.get(sku) !== price);
    problems += missing.length + missingVariants.length + wrong.length;
    console.log(`${book.priceBookId.padEnd(12)} found ${expected.length - missing.length}/${expected.length}${missingVariants.length ? `, ${missingVariants.length} variant price(s) missing` : ''}${wrong.length ? `, ${wrong.length} price mismatch` : ''}`);
    missingVariants.forEach((sku) => console.log(`    missing variant ${sku}`));
    missing.forEach((sku) => console.log(`    missing ${sku}`));
    wrong.forEach(([sku, price]) => console.log(`    ${sku} expected ${price}, got ${found.get(sku)}`));
  }
  console.log(problems ? `FAILED: ${problems} problem(s). Ingestion can lag a few minutes; re-run before investigating.` : 'OK: storefront view matches the catalog.');
  if (problems) process.exitCode = 1;
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
