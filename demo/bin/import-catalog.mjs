#!/usr/bin/env node
// Generates demo/seed/products/<url_key>.json (one per configurable or simple product) from
// demo/seed/catalog/catalog-source.csv and demo/seed/catalog/image-urls.json.
//
//   --placeholder-images     use placeholder URLs for images missing from image-urls.json
//   --allow-missing-prices   write price 0 for rows without guest_price and list their SKUs
//   --out=<dir>              output directory (default demo/seed/products)
//   --dry-run                report only, write nothing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../lib/config.mjs';
import { parseCsv, slugify } from './build-catalog-source.mjs';

const CATALOG_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed/catalog');
const DEFAULT_OUT = path.join(CATALOG_DIR, '../products');
const PLACEHOLDER_BASE = 'https://assets.frescopa.example/frescopa/';
const PRICE_BOOK = 'guest';

const OPTIONS = [
  { code: 'size', label: 'Size', type: 'CONFIGURABLE' },
  { code: 'grind', label: 'Grind', type: 'CONFIGURABLE' },
  { code: 'pack', label: 'Pack', type: 'CONFIGURABLE' },
  { code: 'color', label: 'Color', type: 'SWATCH' },
];
const ATTRIBUTE_CODES = ['collection', 'size', 'grind', 'pack', 'badge'];

const optionId = (label) => slugify(label);

// image-urls.json maps image_file to a URL string or to { url }.
export function loadImageUrls(file) {
  if (!fs.existsSync(file)) return {};
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v : v?.url]).filter(([, v]) => v));
}

export function parsePrice(text) {
  const t = String(text ?? '').trim().replace(/^\$/, '');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid price "${text}"`);
  return n;
}

function makeImageResolver({ imageUrls, placeholderImages, missing }) {
  return (row, role = 'BASE') => {
    const url = imageUrls[row.image_file] || (placeholderImages ? `${PLACEHOLDER_BASE}${row.image_file}` : null);
    if (!url) {
      missing.add(row.image_file);
      return null;
    }
    return { url, label: row.image_subject || row.name, role };
  };
}

function attributesOf(row) {
  return ATTRIBUTE_CODES.filter((code) => row[code]).map((code) => ({ code, value: row[code] }));
}

// Builds the product documents; returns { products: [{ file, doc }], missingPrices, missingImages }.
export function buildProducts(rows, { imageUrls = {}, placeholderImages = false, allowMissingPrices = false } = {}) {
  const missingImages = new Set();
  const missingPrices = [];
  const image = makeImageResolver({ imageUrls, placeholderImages, missing: missingImages });

  const price = (row) => {
    const value = parsePrice(row.guest_price);
    if (value === null) missingPrices.push(row.sku);
    return [{ priceBookId: PRICE_BOOK, regular: value ?? 0 }];
  };

  const bySku = new Map(rows.map((r) => [r.sku, r]));
  const base = (row) => ({
    sku: row.sku,
    name: row.name,
    urlKey: row.url_key,
    status: 'ENABLED',
    category: row.category,
    brand: row.brand,
    ...(row.short_description ? { shortDescription: row.short_description } : {}),
    ...(row.description ? { description: row.description } : {}),
    ...(row.featured ? { featured: /^(true|yes|y|1)$/i.test(row.featured.trim()) } : {}),
  });

  const products = [];
  for (const row of rows.filter((r) => r.type !== 'variant')) {
    const data = base(row);
    const img = image(row);
    if (img) data.images = [img];

    if (row.type === 'simple') {
      data.prices = price(row);
      const attrs = attributesOf(row);
      if (attrs.length) data.attributes = attrs;
    } else {
      const children = rows.filter((r) => r.parent_sku === row.sku);
      if (!children.length) throw new Error(`Configurable ${row.sku} has no variants`);
      const attrs = attributesOf({ collection: row.collection, badge: row.badge });
      if (attrs.length) data.attributes = attrs;

      data.options = OPTIONS.filter((o) => children.some((c) => c[o.code])).map((o) => {
        const values = [];
        for (const c of children) {
          const label = c[o.code];
          if (label && !values.some((v) => v.label === label)) {
            values.push({ id: optionId(label), label, ...(o.code === 'color' && c.color_hex ? { colorHex: c.color_hex } : {}) });
          }
        }
        return { ...o, values };
      });

      data.variants = children.map((c) => {
        const variant = {
          sku: c.sku,
          name: c.name,
          urlKey: c.url_key,
          status: 'ENABLED',
          optionValues: Object.fromEntries(OPTIONS.filter((o) => c[o.code]).map((o) => [o.code, optionId(c[o.code])])),
          prices: price(c),
        };
        const vAttrs = attributesOf({ collection: c.collection || row.collection, badge: c.badge });
        if (vAttrs.length) variant.attributes = vAttrs;
        // Colour variants have their own picture; size and grind variants inherit the parent's.
        if (c.color && c.image_file !== row.image_file) {
          const own = image(c);
          const swatch = image(c, 'SWATCH');
          if (own) variant.images = [own, swatch];
        }
        return variant;
      });
    }
    if (row.parent_sku && !bySku.has(row.parent_sku)) throw new Error(`Unknown parent ${row.parent_sku}`);
    products.push({ file: `${row.url_key}.json`, doc: { metadata: { schemaName: 'aco-product' }, data } });
  }

  if (missingImages.size && !placeholderImages) {
    throw new Error(`${missingImages.size} image(s) missing from image-urls.json (use --placeholder-images until WP-03 lands):\n  ${[...missingImages].join('\n  ')}`);
  }
  if (missingPrices.length && !allowMissingPrices) {
    throw new Error(`${missingPrices.length} row(s) have no guest_price (fill the CSV, or pass --allow-missing-prices to write 0):\n  ${missingPrices.join('\n  ')}`);
  }
  return { products, missingPrices, missingImages: [...missingImages] };
}

function main() {
  const args = parseArgs();
  const out = typeof args.out === 'string' ? path.resolve(args.out) : DEFAULT_OUT;
  const rows = parseCsv(fs.readFileSync(path.join(CATALOG_DIR, 'catalog-source.csv'), 'utf8'));
  const imageUrls = loadImageUrls(path.join(CATALOG_DIR, 'image-urls.json'));
  let result;
  try {
    result = buildProducts(rows, {
      imageUrls,
      placeholderImages: !!args['placeholder-images'],
      allowMissingPrices: !!args['allow-missing-prices'],
    });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  if (!args['dry-run']) {
    fs.mkdirSync(out, { recursive: true });
    for (const f of fs.readdirSync(out).filter((n) => n.endsWith('.json'))) fs.unlinkSync(path.join(out, f));
    for (const { file, doc } of result.products) fs.writeFileSync(path.join(out, file), `${JSON.stringify(doc, null, 2)}\n`);
  }
  console.log(`${args['dry-run'] ? 'Would write' : 'Wrote'} ${result.products.length} product files to ${out}`);
  if (result.missingPrices.length) console.log(`Price 0 written for ${result.missingPrices.length} SKUs without guest_price:\n  ${result.missingPrices.join('\n  ')}`);
  if (args['placeholder-images']) console.log('Placeholder image URLs used where image-urls.json has no entry.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
