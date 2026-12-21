import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyOverrides, buildRows, findParent, parseCsv, parseSuffix, slugify, toCsv,
} from '../bin/build-catalog-source.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed/catalog');

test('parseSuffix: size x grind, pack, weight and colour', () => {
  assert.deepEqual(parseSuffix('2LB-ES'), { size: '2 lb', grind: 'Espresso', label: '2 lb / Espresso' });
  assert.equal(parseSuffix('10-WB').size, '10 oz');
  assert.deepEqual(parseSuffix('50'), { pack: '50 ct', label: '50 ct' });
  assert.deepEqual(parseSuffix('4OZ'), { size: '4 oz', label: '4 oz' });
  const c = parseSuffix('MBK');
  assert.equal(c.color, 'Matte Black');
  assert.match(c.color_hex, /^#[0-9A-F]{6}$/);
  assert.throws(() => parseSuffix('XX'), /Unrecognised/);
});

test('findParent: nests by longest SKU prefix', () => {
  const set = new Set(['FRE-COF-CD', 'FRE-COF-CD-12-WB', 'FRE-COF-PD', 'FRE-COF-CBC', 'FRE-COF-CB']);
  assert.equal(findParent('FRE-COF-CD-12-WB', set), 'FRE-COF-CD');
  assert.equal(findParent('FRE-COF-CD', set), null);
  assert.equal(findParent('FRE-COF-CBC', set), null);
});

test('slugify and csv round trip', () => {
  assert.equal(slugify('Medio Día Half-Caff & Co'), 'medio-dia-half-caff-and-co');
  const rows = parseCsv(toCsv([{ sku: 'A', name: 'x, "y"' }], ['sku', 'name']));
  assert.deepEqual(rows, [{ sku: 'A', name: 'x, "y"' }]);
});

test('buildRows: manifest yields 148 rows, 23/90/35, no B2B, parents exist', () => {
  const rows = buildRows(parseCsv(fs.readFileSync(path.join(dir, 'sku_image_manifest.csv'), 'utf8')));
  const count = (t) => rows.filter((r) => r.type === t).length;
  assert.equal(rows.length, 148);
  assert.deepEqual([count('configurable'), count('variant'), count('simple')], [23, 90, 35]);
  ['TMP-GRD-CB', 'BRW-BAT-12'].forEach((sku) => assert.ok(!rows.some((r) => r.sku === `FRE-${sku}` || r.sku === sku)));
  assert.equal(rows.filter((r) => r.sku.startsWith('FRE-B2B')).length, 0);
  const skus = new Set(rows.map((r) => r.sku));
  rows.filter((r) => r.type === 'variant').forEach((r) => assert.ok(skus.has(r.parent_sku), r.sku));
  assert.equal(rows.find((r) => r.sku === 'FRE-RSV-EG').collection, 'Reserve');
});

test('applyOverrides fills blanks only and the committed CSV has prices and notes', () => {
  const out = applyOverrides([{ sku: 'A', guest_price: '', description: 'keep' }], [{
    sku: 'A', guest_price: '9.00', description: 'x', notes: 'placeholder',
  }]);
  assert.deepEqual(out[0], {
    sku: 'A', guest_price: '9.00', description: 'keep', notes: 'placeholder',
  });
  const rows = parseCsv(fs.readFileSync(path.join(dir, 'catalog-source.csv'), 'utf8'));
  assert.equal(rows.filter((r) => r.type !== 'configurable' && !r.guest_price).length, 0);
  assert.ok(rows.every((r) => ['from-v2', 'placeholder', 'products.csv'].includes(r.notes) || r.notes.endsWith('price invented at user request')));
});

test('products-master.csv: 148 non-B2B SKUs in en_US and es_US, guest prices match the catalog', () => {
  const master = parseCsv(fs.readFileSync(path.join(dir, 'products-master.csv'), 'utf8'));
  const en = master.filter((m) => m.locale === 'en_US');
  assert.equal(master.length, 296);
  assert.equal(en.length, 148);
  assert.equal(master.filter((m) => m.locale === 'es_US').length, 148);
  assert.ok(!master.some((m) => /^(TMP-GRD-CB|BRW-BAT-12)$/.test(m.sku)));
  assert.equal(en.filter((m) => m.price_sale).length, 30);
  const rows = parseCsv(fs.readFileSync(path.join(dir, 'catalog-source.csv'), 'utf8'));
  const price = new Map(rows.map((r) => [r.sku, r.guest_price]));
  en.filter((m) => price.get(m.sku)).forEach((m) => assert.equal(Number(price.get(m.sku)), Number(m.price_default), m.sku));
  const cd = rows.find((r) => r.sku === 'FRE-COF-CD');
  assert.equal(cd.description, en.find((m) => m.sku === 'FRE-COF-CD').description);
});
