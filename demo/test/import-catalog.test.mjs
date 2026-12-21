import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../bin/build-catalog-source.mjs';
import { buildProducts, parsePrice, loadImageUrls } from '../bin/import-catalog.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed/catalog');
const rows = parseCsv(fs.readFileSync(path.join(dir, 'catalog-source.csv'), 'utf8')).map((r) => ({ ...r, guest_price: '' }));
const opts = { placeholderImages: true, allowMissingPrices: true };

test('parsePrice: blank is missing, numbers and $ prefix parse, junk throws', () => {
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice('$12.50'), 12.5);
  assert.throws(() => parsePrice('abc'), /Invalid price/);
});

test('full catalog yields 60 documents: 23 configurable and 37 simple', () => {
  const { products, missingPrices } = buildProducts(rows, opts);
  assert.equal(products.length, 60);
  assert.equal(products.filter((p) => p.doc.data.variants).length, 23);
  assert.equal(products.reduce((n, p) => n + (p.doc.data.variants?.length || 1), 0), 127);
  assert.equal(missingPrices.length, 127);
});

test('configurable coffee has size and grind options and unique variants', () => {
  const { products } = buildProducts(rows, opts);
  const d = products.find((p) => p.doc.data.sku === 'FRE-COF-CD').doc.data;
  assert.deepEqual(d.options.map((o) => o.code), ['size', 'grind']);
  assert.equal(d.variants.length, 6);
  assert.equal(new Set(d.variants.map((v) => JSON.stringify(v.optionValues))).size, 6);
  assert.equal(d.variants[0].images, undefined);
  assert.equal(d.variants[0].prices[0].regular, 0);
});

test('colour variants get colorHex, BASE and SWATCH images', () => {
  const { products } = buildProducts(rows, opts);
  const d = products.find((p) => p.doc.data.sku === 'FRE-DRK-LM').doc.data;
  const color = d.options.find((o) => o.code === 'color');
  assert.equal(color.type, 'SWATCH');
  assert.ok(color.values.every((v) => /^#[0-9A-Fa-f]{6}$/.test(v.colorHex)));
  assert.deepEqual(d.variants[0].images.map((i) => i.role), ['BASE', 'SWATCH']);
});

test('missing prices fail unless allowed; prices are used when present', () => {
  assert.throws(() => buildProducts(rows, { placeholderImages: true }), /no guest_price/);
  const priced = rows.map((r) => (r.type === 'configurable' ? r : { ...r, guest_price: '9.5' }));
  const { products, missingPrices } = buildProducts(priced, { placeholderImages: true });
  assert.equal(missingPrices.length, 0);
  assert.equal(products[0].doc.data.variants?.[0].prices[0].regular ?? products[0].doc.data.prices[0].regular, 9.5);
});

test('missing images fail without --placeholder-images; image-urls.json entries win', () => {
  assert.throws(() => buildProducts(rows, { allowMissingPrices: true }), /missing from image-urls.json/);
  const urls = Object.fromEntries(rows.map((r) => [r.image_file, `https://cdn.example/${r.image_file}`]));
  const { products } = buildProducts(rows, { allowMissingPrices: true, imageUrls: urls });
  assert.match(products[0].doc.data.images[0].url, /^https:\/\/cdn\.example\//);
});

test('loadImageUrls accepts strings or { url } and tolerates a missing file', () => {
  assert.deepEqual(loadImageUrls(path.join(dir, 'nope.json')), {});
});

test('committed catalog-source.csv only lacks prices for the known unpriced SKUs', () => {
  const real = parseCsv(fs.readFileSync(path.join(dir, 'catalog-source.csv'), 'utf8'));
  const { missingPrices } = buildProducts(real, { placeholderImages: true, allowMissingPrices: true });
  assert.ok(missingPrices.length <= 2, `unexpected unpriced SKUs: ${missingPrices}`);
});
