#!/usr/bin/env node
// Builds demo/seed/catalog/catalog-overrides.csv: prices and descriptions for catalog-source.csv.
// Prices and descriptions come from the v2 site's public ACO storefront (read-only) where the SKU
// matches (v2 SKUs are the same as ours, lower-cased). Rows with no description in v2 get a drafted
// placeholder built only from the row's own facts. Unmatched prices stay blank.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, toCsv } from './build-catalog-source.mjs';

const CATALOG_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed/catalog');
const ENDPOINT = 'https://na1-sandbox.api.commerce.adobe.com/QrfgtqmB84aohQct13GaFX/graphql';
const HEADERS = {
  'AC-View-ID': '7e275904-b1ce-48e2-b61f-6abf44a60952',
  'AC-Price-Book-ID': 'v2-default',
  'Content-Type': 'application/json',
};
const FIELDS = ['sku', 'guest_price', 'short_description', 'description', 'notes'];

async function gql(query, variables) {
  const res = await fetch(ENDPOINT, { method: 'POST', headers: HEADERS, body: JSON.stringify({ query, variables }) });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

async function fetchV2() {
  const search = `query($p:Int){productSearch(phrase:"",page_size:50,current_page:$p){total_count items{productView{
    __typename sku description shortDescription
    ... on SimpleProductView{price{final{amount{value}}}}}}}}`;
  const products = new Map();
  for (let page = 1; page <= 20; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const data = await gql(search, { p: page });
    data.productSearch.items.forEach((i) => products.set(i.productView.sku.toUpperCase(), i.productView));
    if (products.size >= data.productSearch.total_count) break;
  }
  const prices = new Map();
  products.forEach((p, sku) => { if (p.price) prices.set(sku, p.price.final.amount.value); });
  const variantQuery = `query($s:String!){variants(sku:$s){variants{product{sku
    ... on SimpleProductView{price{final{amount{value}}}}}}}}`;
  const complex = [...products.values()].filter((p) => p.__typename !== 'SimpleProductView');
  for (const c of complex) {
    // eslint-disable-next-line no-await-in-loop
    const data = await gql(variantQuery, { s: c.sku });
    data.variants.variants.forEach((v) => prices.set(v.product.sku.toUpperCase(), v.product.price.final.amount.value));
  }
  return { products, prices };
}

export function draft(row, byUpperSku) {
  const parent = row.parent_sku ? byUpperSku.get(row.parent_sku) : null;
  if (row.type === 'variant') {
    const base = parent ? parent.name : row.name;
    return {
      short_description: `${base} in ${row.option_label}.`,
      description: `${row.name} is part of the ${base} range from ${row.brand}, available in ${row.option_label}.`,
    };
  }
  return {
    short_description: `${row.name} from ${row.brand}.`,
    description: `${row.name} is a ${row.brand} ${row.category.toLowerCase()} product.`,
  };
}

async function main() {
  const rows = parseCsv(fs.readFileSync(path.join(CATALOG_DIR, 'catalog-source.csv'), 'utf8'));
  const byUpperSku = new Map(rows.map((r) => [r.sku, r]));
  const { products, prices } = await fetchV2();
  const out = [];
  const unmatchedPrice = [];
  rows.forEach((r) => {
    const o = { sku: r.sku };
    const notes = [];
    if (r.type !== 'configurable') {
      if (prices.has(r.sku)) o.guest_price = Number(prices.get(r.sku)).toFixed(2);
      else unmatchedPrice.push(r.sku);
    }
    const v2 = products.get(r.sku);
    if (v2 && v2.description) {
      o.short_description = v2.shortDescription || '';
      o.description = v2.description;
      notes.push('from-v2');
    } else {
      Object.assign(o, draft(r, byUpperSku));
      notes.push('placeholder');
    }
    o.notes = notes.join(';');
    out.push(o);
  });
  fs.writeFileSync(path.join(CATALOG_DIR, 'catalog-overrides.csv'), toCsv(out, FIELDS));
  const count = (n) => out.filter((o) => o.notes === n).length;
  console.log(`catalog-overrides.csv: ${out.length} rows; priced ${out.filter((o) => o.guest_price).length}; from-v2 ${count('from-v2')}; placeholder ${count('placeholder')}`);
  console.log(`unmatched prices: ${unmatchedPrice.join(' ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
