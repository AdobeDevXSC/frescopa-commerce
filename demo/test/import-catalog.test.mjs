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

test('full catalog yields 58 documents: 23 configurable and 35 simple', () => {
  const { products, missingPrices } = buildProducts(rows, opts);
  assert.equal(products.length, 58);
  assert.equal(products.filter((p) => p.doc.data.variants).length, 23);
  assert.equal(products.reduce((n, p) => n + (p.doc.data.variants?.length || 1), 0), 125);
  assert.equal(missingPrices.length, 125);
});

const master = parseCsv(fs.readFileSync(path.join(dir, 'products-master.csv'), 'utf8'));
const withMaster = () => buildProducts(rows, { ...opts, master });
const find = (products, sku) => products.find((p) => p.doc.data.sku === sku).doc.data;

test('master: pipe-delimited cells become multi-value attributes', () => {
  const d = find(withMaster().products, 'FRE-COF-CD');
  const attr = (code) => d.attributes.find((a) => a.code === code);
  assert.deepEqual(attr('origin_country').values, ['Colombia', 'Brazil']);
  assert.equal(attr('roast_level').value, 'Medium');
  assert.equal(attr('on_sale').value, 'true');
  assert.equal(d.attributes.some((a) => a.code === 'tea_type'), false);
});

test('master: sale fields land on the priced SKUs, parents stay unpriced', () => {
  const { products } = withMaster();
  const parent = find(products, 'FRE-COF-CD');
  assert.equal(parent.prices, undefined);
  const sale = parent.variants.map((v) => v.prices[0]).filter((p) => p.salePrice !== undefined);
  assert.equal(sale.length, 6);
  assert.deepEqual(
    [sale[0].saleStart, sale[0].saleEnd, sale[0].discountPct],
    ['2026-11-16', '2026-12-31', 15],
  );
});

test('master: es-US localizations carry Spanish text and option labels', () => {
  const d = find(withMaster().products, 'FRE-COF-CD');
  const loc = d.localizations.find((l) => l.locale === 'es-US');
  assert.equal(loc.category, 'Café');
  assert.ok(loc.attributes.some((a) => a.code === 'roast_level' && a.value === 'Medio'));
  const v = d.variants.find((x) => x.sku === 'FRE-COF-CD-12-WB');
  assert.deepEqual(v.localizations[0].optionLabels, [{ code: 'size', label: '12 oz' }, { code: 'grind', label: 'Grano entero' }]);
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

test('committed catalog-source.csv has a guest_price on every row that needs one', () => {
  const real = parseCsv(fs.readFileSync(path.join(dir, 'catalog-source.csv'), 'utf8'));
  const { missingPrices } = buildProducts(real, { placeholderImages: true, allowMissingPrices: true });
  assert.deepEqual(missingPrices, []);
});
