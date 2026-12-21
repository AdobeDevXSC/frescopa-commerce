import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pdpProducts, pdpPath, skuPrefixOf } from '../tools/pdp-metadata/pdp-metadata.js';

const prefix = skuPrefixOf(JSON.parse(fs.readFileSync('demo/seed/settings.json', 'utf8')));
const seeds = pdpProducts(fs.readFileSync('demo/seed/catalog/catalog-source.csv', 'utf8'), prefix);

test('seed sheet yields one PDP per configurable/simple product', () => {
  assert.equal(seeds.length, 58);
  assert.equal(new Set(seeds.map((s) => pdpPath(s.urlKey, s.sku))).size, 58);
});

test('PDP path matches getProductLink shape', () => {
  assert.equal(pdpPath('casa-dorada-blend', 'FRS-FRE-COF-CD'), '/products/casa-dorada-blend/frs-fre-cof-cd');
});

test('committed metadata.json covers every PDP URL', () => {
  const rows = JSON.parse(fs.readFileSync('tools/pdp-metadata/metadata.json', 'utf8')).data.data;
  const urls = new Set(rows.map((r) => r.URL));
  seeds.forEach((s) => assert.ok(urls.has(pdpPath(s.urlKey, s.sku)), s.sku));
});
