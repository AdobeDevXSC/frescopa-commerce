#!/usr/bin/env node
// Extracts the columns this demo uses from the full product master export (products.csv) into
// demo/seed/catalog/products-master.csv. Rows with b2b_only=true and the B2B price columns are dropped.
//   node bin/extract-product-master.mjs <path/to/products.csv>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv, toCsv } from './build-catalog-source.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed/catalog/products-master.csv');

export const MASTER_COLUMNS = [
  'locale', 'sku', 'name', 'short_description', 'description', 'product_family',
  'size_label', 'grind', 'color',
  'roast_level', 'origin_country', 'origin_region', 'flavor_notes', 'flavor_profile', 'coffee_type', 'process',
  'certifications', 'brew_method', 'caffeine_level', 'tea_type', 'equipment_type',
  'badge', 'is_featured', 'is_new', 'is_best_seller', 'on_sale',
  'sale_start', 'sale_end', 'discount_pct', 'price_default', 'price_sale',
];

export function extractMaster(rows) {
  return rows.filter((r) => r.b2b_only !== 'true').map((r) => Object.fromEntries(MASTER_COLUMNS.map((c) => [c, r[c] ?? ''])));
}

function main() {
  const input = process.argv[2];
  if (!input) { console.error('Usage: node bin/extract-product-master.mjs <products.csv>'); process.exit(1); }
  const rows = extractMaster(parseCsv(fs.readFileSync(input, 'utf8')));
  fs.writeFileSync(OUT, toCsv(rows, MASTER_COLUMNS));
  console.log(`products-master.csv: ${rows.length} rows (${new Set(rows.map((r) => r.sku)).size} SKUs x ${new Set(rows.map((r) => r.locale)).size} locales)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
