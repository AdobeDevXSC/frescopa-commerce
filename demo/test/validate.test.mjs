import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCatalog } from '../lib/validate.mjs';
import { loadLocalCatalog } from '../lib/catalog.mjs';
import { loadSchema } from '../lib/config.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/catalog');
const schema = loadSchema();

const fresh = () => structuredClone(loadLocalCatalog(dir));
const run = (c) => validateCatalog({ schema, ...c });
const has = (r, re) => r.errors.some((e) => re.test(`${e.where} ${e.message}`));
const mutate = (fn) => { const c = fresh(); fn(c); return run(c); };

test('valid fixture catalog passes', () => {
  const r = run(fresh());
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
});

for (const field of ['sku', 'name', 'urlKey', 'status']) {
  test(`schema: missing ${field} is an error`, () => {
    const r = mutate((c) => { delete c.products[0].data[field]; });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.where.startsWith('/products/beans')));
  });
}
test('schema: invalid status enum', () => {
  const r = mutate((c) => { c.products[0].data.status = 'MAYBE'; });
  assert.equal(r.ok, false);
  assert.ok(has(r, /beans.*status|status/i));
});

test('schema: bad urlKey pattern', () => {
  const r = mutate((c) => { c.products[0].data.urlKey = 'Bad Slug!'; });
  assert.equal(r.ok, false);
  assert.ok(has(r, /urlKey/));
});

test('duplicate sku', () => {
  const r = mutate((c) => { c.products[1].data.sku = c.products[0].data.sku; });
  assert.ok(has(r, /duplicate sku "BEAN-1"/));
});

test('duplicate urlKey', () => {
  const r = mutate((c) => { c.products[1].data.urlKey = c.products[0].data.urlKey; });
  assert.ok(has(r, /duplicate urlKey "house-beans"/));
});

test('unknown priceBookId', () => {
  const r = mutate((c) => { c.products[0].data.prices.push({ priceBookId: 'ghost', regular: 1 }); });
  assert.ok(has(r, /price book "ghost" is not in settings/));
});

test('product with no prices', () => {
  const r = mutate((c) => { delete c.products[0].data.prices; });
  assert.ok(has(r, /at least one price is required/));
});

test('attribute code not in metadata', () => {
  const r = mutate((c) => { c.products[0].data.attributes = [{ code: 'mystery', value: 'x' }]; });
  assert.ok(has(r, /attribute "mystery" has no row/));
});

test('defaultPriceBookId not in price books', () => {
  const r = mutate((c) => { c.settings.defaultPriceBookId = 'nope'; });
  assert.ok(has(r, /defaultPriceBookId "nope"/));
});

test('derivedFrom pointing at a missing book', () => {
  const r = mutate((c) => { c.priceBooks[1].derivedFrom = 'missing'; });
  assert.ok(has(r, /derivedFrom "missing" does not exist/));
});

test('no price books and empty locale are errors', () => {
  const r = mutate((c) => { c.priceBooks = []; c.settings.locale = ''; c.settings.defaultPriceBookId = ''; });
  assert.ok(has(r, /at least one price book/));
  assert.ok(has(r, /locale is required/));
});

test('empty catalogViewId is only a warning', () => {
  const r = mutate((c) => { c.settings.catalogViewId = ''; });
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => /catalogViewId/.test(w.message)));
});

test('missing brand/category metadata rows are warnings', () => {
  const r = mutate((c) => { c.metadata = c.metadata.filter((m) => m.code !== 'brand'); });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => /"brand" has no metadata row/.test(w.message)));
});

const configurable = () => ({
  path: '/products/coffee',
  data: {
    sku: 'COF',
    name: 'Coffee',
    urlKey: 'coffee',
    status: 'ENABLED',
    category: 'Coffee',
    options: [
      {
        code: 'size', label: 'Size', type: 'CONFIGURABLE', values: [{ id: '12', label: '12 oz' }, { id: '2lb', label: '2 lb' }],
      },
      {
        code: 'roast', label: 'Roast', type: 'CONFIGURABLE', values: [{ id: 'dk', label: 'Dark' }],
      },
    ],
    variants: [
      {
        sku: 'COF-12', name: 'Coffee 12', urlKey: 'coffee-12', status: 'ENABLED', optionValues: { size: '12', roast: 'dk' }, prices: [{ priceBookId: 'base', regular: 10 }],
      },
      {
        sku: 'COF-2LB', name: 'Coffee 2lb', urlKey: 'coffee-2lb', status: 'ENABLED', optionValues: { size: '2lb', roast: 'dk' }, prices: [{ priceBookId: 'base', regular: 30 }],
      },
    ],
  },
});
const withConfigurable = (fn = () => {}) => mutate((c) => {
  c.priceBooks = c.priceBooks.length ? c.priceBooks : [];
  const p = configurable();
  p.data.variants.forEach((v) => v.prices.forEach((x) => { x.priceBookId = c.priceBooks[0].priceBookId; }));
  c.metadata.push({
    code: 'size', label: 'Size', dataType: 'TEXT', filterable: true, searchable: true, sortable: false, visibleIn: [],
  });
  c.metadata.push({
    code: 'roast', label: 'Roast', dataType: 'TEXT', filterable: true, searchable: true, sortable: false, visibleIn: [],
  });
  c.products.push(p);
  fn(p.data, c);
});

test('configurable product: valid without parent prices', () => {
  const r = withConfigurable();
  assert.deepEqual(r.errors, []);
});

test('configurable product: duplicate variant sku across the catalog', () => {
  const r = withConfigurable((d, c) => { d.variants[0].sku = c.products[0].data.sku; });
  assert.ok(has(r, /duplicate sku "BEAN-1"/));
});

test('configurable product: option combination used twice', () => {
  const r = withConfigurable((d) => { d.variants[1].optionValues = { ...d.variants[0].optionValues }; });
  assert.ok(has(r, /option combination .* already used/));
});

test('configurable product: optionValues key or value not in options', () => {
  assert.ok(has(withConfigurable((d) => { d.variants[0].optionValues.pack = '20'; }), /key "pack" is not in options/));
  assert.ok(has(withConfigurable((d) => { d.variants[0].optionValues.size = '9'; }), /no value "9"/));
  assert.ok(has(withConfigurable((d) => { delete d.variants[0].optionValues.roast; }), /missing option "roast"/));
});

test('configurable product: parent prices, unpriced variant and unknown option attribute', () => {
  const priced = withConfigurable((d, c) => { d.prices = [{ priceBookId: c.priceBooks[0].priceBookId, regular: 1 }]; });
  assert.ok(has(priced, /cannot have prices/));
  assert.ok(has(withConfigurable((d) => { d.variants[0].prices = []; }), /at least one price/));
  assert.ok(has(withConfigurable((d) => { d.options[0].code = 'weight'; d.variants.forEach((v) => { v.optionValues.weight = v.optionValues.size; delete v.optionValues.size; }); }), /option "weight" has no row/));
});

test('configurable product: swatch values need a colorHex; unused values warn', () => {
  const r = withConfigurable((d) => { d.options[0].type = 'SWATCH'; d.options[1].values.push({ id: 'lt', label: 'Light' }); });
  assert.ok(has(r, /SWATCH.*needs a colorHex/));
  assert.ok(r.warnings.some((w) => /value "lt" is not used/.test(w.message)));
});
