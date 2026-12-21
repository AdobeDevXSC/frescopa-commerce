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
const MASTER_FILE = path.join(CATALOG_DIR, 'products-master.csv');
const PLACEHOLDER_BASE = 'https://assets.frescopa.example/frescopa/';
const PRICE_BOOK = 'guest';

const OPTIONS = [
  { code: 'size', label: 'Size', type: 'CONFIGURABLE' },
  { code: 'grind', label: 'Grind', type: 'CONFIGURABLE' },
  { code: 'pack', label: 'Pack', type: 'CONFIGURABLE' },
  { code: 'color', label: 'Color', type: 'SWATCH' },
];
const ATTRIBUTE_CODES = ['collection', 'size', 'grind', 'pack', 'badge'];

// Master columns sent as ACO attributes; a pipe-delimited cell becomes a multi-value attribute.
export const MASTER_ATTRIBUTES = [
  'roast_level', 'origin_country', 'origin_region', 'flavor_notes', 'flavor_profile', 'coffee_type', 'process',
  'certifications', 'brew_method', 'caffeine_level', 'tea_type', 'equipment_type',
  'is_featured', 'is_new', 'is_best_seller', 'on_sale',
];
// Master column holding the label of each variant option in the other locales.
const OPTION_LABEL_COLUMN = {
  size: 'size_label', pack: 'size_label', grind: 'grind', color: 'color',
};
const BASE_LOCALE = 'en_US';

const optionId = (label) => slugify(label);

const toAttribute = (code, cell) => {
  const values = String(cell).split('|').map((v) => v.trim()).filter(Boolean);
  if (!values.length) return null;
  return values.length > 1 ? { code, values } : { code, value: values[0] };
};

// Indexes the master rows: Map(locale -> Map(sku -> row)).
export function indexMaster(rows = []) {
  const out = new Map();
  rows.forEach((r) => {
    if (!out.has(r.locale)) out.set(r.locale, new Map());
    out.get(r.locale).set(r.sku, r);
  });
  return out;
}

const masterAttributes = (m) => (m ? MASTER_ATTRIBUTES.map((c) => toAttribute(c, m[c])).filter(Boolean) : []);

const salePriceOf = (m) => {
  const sale = parsePrice(m?.price_sale);
  if (sale === null) return {};
  return {
    salePrice: sale,
    ...(m.sale_start ? { saleStart: m.sale_start } : {}),
    ...(m.sale_end ? { saleEnd: m.sale_end } : {}),
    ...(m.discount_pct ? { discountPct: Number(m.discount_pct) } : {}),
  };
};

// Localization documents (one per non-base locale) for a master SKU; undefined when the SKU has none.
function localizationsOf(master, sku, { optionCodes = [], variant = false } = {}) {
  const out = [...master]
    .filter(([locale, bySku]) => locale !== BASE_LOCALE && bySku.has(sku))
    .map(([locale, bySku]) => {
      const m = bySku.get(sku);
      const badge = toAttribute('badge', m.badge);
      const attrs = [...masterAttributes(m), ...(badge ? [badge] : [])];
      const loc = {
        locale: locale.replace('_', '-'),
        name: m.name,
        ...(m.short_description ? { shortDescription: m.short_description } : {}),
        ...(m.description ? { description: m.description } : {}),
        ...(m.product_family ? { category: m.product_family } : {}),
        ...(attrs.length ? { attributes: attrs } : {}),
      };
      if (variant) {
        const optionLabels = optionCodes.map((code) => ({ code, label: m[OPTION_LABEL_COLUMN[code]] })).filter((o) => o.label);
        if (optionLabels.length) loc.optionLabels = optionLabels;
      }
      return loc;
    });
  return out.length ? out : undefined;
}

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

function attributesOf(row, m) {
  return [...ATTRIBUTE_CODES.filter((code) => row[code]).map((code) => ({ code, value: row[code] })), ...masterAttributes(m)];
}

// Builds the product documents; returns { products: [{ file, doc }], missingPrices, missingImages }.
export function buildProducts(rows, {
  imageUrls = {}, placeholderImages = false, allowMissingPrices = false, master: masterRows = [],
} = {}) {
  const master = indexMaster(masterRows);
  const baseOf = (sku) => master.get(BASE_LOCALE)?.get(sku);
  const missingImages = new Set();
  const missingPrices = [];
  const image = makeImageResolver({ imageUrls, placeholderImages, missing: missingImages });

  const price = (row) => {
    const value = parsePrice(row.guest_price);
    if (value === null) missingPrices.push(row.sku);
    return [{ priceBookId: PRICE_BOOK, regular: value ?? 0, ...salePriceOf(baseOf(row.sku)) }];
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
      const attrs = attributesOf(row, baseOf(row.sku));
      if (attrs.length) data.attributes = attrs;
      const locs = localizationsOf(master, row.sku);
      if (locs) data.localizations = locs;
    } else {
      const children = rows.filter((r) => r.parent_sku === row.sku);
      if (!children.length) throw new Error(`Configurable ${row.sku} has no variants`);
      const attrs = attributesOf({ collection: row.collection, badge: row.badge }, baseOf(row.sku));
      if (attrs.length) data.attributes = attrs;
      const locs = localizationsOf(master, row.sku);
      if (locs) data.localizations = locs;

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
        const vAttrs = attributesOf({ collection: c.collection || row.collection, badge: c.badge }, baseOf(c.sku));
        if (vAttrs.length) variant.attributes = vAttrs;
        const vLocs = localizationsOf(master, c.sku, { optionCodes: Object.keys(variant.optionValues), variant: true });
        if (vLocs) variant.localizations = vLocs;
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
      master: fs.existsSync(MASTER_FILE) ? parseCsv(fs.readFileSync(MASTER_FILE, 'utf8')) : [],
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
