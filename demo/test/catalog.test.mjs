import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalCatalog } from '../lib/catalog.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/catalog');

test('loadLocalCatalog: reads settings and products from a directory', () => {
  const c = loadLocalCatalog(dir);
  assert.equal(c.settings.locale, 'en-US');
  assert.equal(c.settings.skuPrefix, 'T-');
  assert.equal(c.settings.catalogViewId, 'view-123');
  assert.equal(c.settings.defaultPriceBookId, 'base');
  assert.deepEqual(c.priceBooks.map((b) => b.priceBookId), ['base', 'vip']);
  assert.equal(c.priceBooks[1].adjustPercent, -15);
  assert.deepEqual(c.metadata.map((m) => m.code), ['brand', 'category', 'roast']);
  assert.equal(c.shoppers.length, 1);
  assert.match(c.source, /local seed/);
});

test('loadLocalCatalog: products sorted with /products/<name> paths', () => {
  const c = loadLocalCatalog(dir);
  assert.deepEqual(c.products.map((p) => p.path), ['/products/beans', '/products/espresso', '/products/tea']);
  assert.equal(c.products[1].data.sku, 'ESP-1');
});

test('configurable fixtures: validate, expand and survive the DA structured-content round trip', async () => {
  const { convertJsonToHtml, convertHtmlToJson } = await import('@adobe/da-sc-sdk');
  const { normalizeProduct } = await import('../lib/catalog.mjs');
  const c = loadLocalCatalog(path.join(path.dirname(dir), 'configurable'));
  const coffee = c.products.find((p) => p.data.sku === 'COF-TEST').data;
  const { html } = convertJsonToHtml({ json: { metadata: { schemaName: 'aco-product' }, data: coffee } });
  const back = normalizeProduct(convertHtmlToJson({ html }).json.data);
  assert.deepEqual(back, coffee);
});

test('seed products survive the DA round trip unchanged (booleans and numbers in attribute values)', async () => {
  const { convertJsonToHtml, convertHtmlToJson } = await import('@adobe/da-sc-sdk');
  const { normalizeProduct, loadLocalCatalog: load } = await import('../lib/catalog.mjs');
  const { SEED_DIR } = await import('../lib/config.mjs');
  const { products } = load(SEED_DIR);
  const flagged = products.filter((p) => JSON.stringify(p.data).includes('"true"') || JSON.stringify(p.data).includes('"false"'));
  assert.ok(flagged.length > 0);
  assert.ok(products.some((p) => p.data.variants?.length));
  for (const p of products) {
    const { html } = convertJsonToHtml({ json: { metadata: { schemaName: 'aco-product' }, data: p.data } });
    assert.deepEqual(normalizeProduct(convertHtmlToJson({ html }).json.data), p.data, p.path);
  }
});
