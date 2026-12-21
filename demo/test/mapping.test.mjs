import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toFeedProduct, toFeedProducts, toFeedPrices, toFeedPriceBooks, toFeedMetadata, hashOf, round2, prefixed,
} from '../lib/mapping.mjs';

const settings = { locale: 'en-US', skuPrefix: 'P-' };
const base = {
  sku: 'A1', name: 'Alpha', urlKey: 'alpha', status: 'ENABLED',
};

const hasUndefined = (o) => JSON.stringify(o, (k, v) => (v === undefined ? '__UNDEF__' : v)).includes('__UNDEF__');

test('helpers: round2 and prefixed', () => {
  assert.equal(round2(12.7415), 12.74);
  assert.equal(prefixed('P-', 'A'), 'P-A');
  assert.equal(prefixed(undefined, 'A'), 'A');
});

test('toFeedProduct: core fields, prefix, locale, defaults', () => {
  const p = toFeedProduct({ sku: 'A1', name: 'Alpha', urlKey: 'alpha' }, { settings });
  assert.equal(p.sku, 'P-A1');
  assert.deepEqual(p.source, { locale: 'en-US' });
  assert.equal(p.status, 'ENABLED');
  assert.deepEqual(p.visibleIn, ['CATALOG', 'SEARCH']);
  assert.deepEqual(p.metaTags, { title: 'Alpha' });
  assert.equal('attributes' in p, false);
  assert.equal('images' in p, false);
});

test('toFeedProduct: keeps explicit status', () => {
  assert.equal(toFeedProduct({ ...base, status: 'DISABLED' }, { settings }).status, 'DISABLED');
});

test('toFeedProduct: visibleIn mapping', () => {
  const v = (visibleIn) => toFeedProduct({ ...base, visibleIn }, { settings }).visibleIn;
  assert.deepEqual(v('CATALOG_AND_SEARCH'), ['CATALOG', 'SEARCH']);
  assert.deepEqual(v('CATALOG'), ['CATALOG']);
  assert.deepEqual(v('SEARCH'), ['SEARCH']);
  assert.deepEqual(v('HIDDEN'), []);
  assert.deepEqual(v(undefined), ['CATALOG', 'SEARCH']);
});

test('toFeedProduct: attributes from brand, category and extras', () => {
  const p = toFeedProduct({
    ...base,
    brand: 'B',
    category: 'Tea',
    attributes: [{ code: 'roast', value: 'dark' }, { code: 'n', value: 5 }, { code: 'empty', value: '' }, { value: 'nocode' }],
  }, { settings });
  assert.deepEqual(p.attributes, [
    { code: 'brand', values: ['B'] },
    { code: 'category', values: ['Tea'] },
    { code: 'roast', values: ['dark'] },
    { code: 'n', values: ['5'] },
  ]);
});

test('toFeedProduct: images and roles', () => {
  const p = toFeedProduct({
    ...base,
    images: [
      { url: 'https://x/1.jpg', label: 'one' },
      { url: 'https://x/2.jpg' },
      { url: 'https://x/3.jpg', role: 'SWATCH' },
      { url: 'https://x/4.jpg', role: 'BASE' },
      { label: 'no url' },
    ],
  }, { settings });
  assert.deepEqual(p.images, [
    { url: 'https://x/1.jpg', label: 'one', roles: ['BASE', 'SMALL', 'THUMBNAIL'] },
    { url: 'https://x/2.jpg' },
    { url: 'https://x/3.jpg', roles: ['SWATCH'] },
    { url: 'https://x/4.jpg', roles: ['BASE', 'SMALL', 'THUMBNAIL'] },
  ]);
});

test('toFeedProduct: metaTags title/description', () => {
  const short = toFeedProduct({ ...base, shortDescription: 'short', description: 'long' }, { settings });
  assert.deepEqual(short.metaTags, { title: 'Alpha', description: 'short' });
  assert.equal(short.description, 'long');
  assert.equal(short.shortDescription, 'short');
  const long = toFeedProduct({ ...base, description: 'x'.repeat(300) }, { settings });
  assert.equal(long.metaTags.description.length, 160);
  assert.equal('shortDescription' in long, false);
});

test('toFeedProduct: no undefined values emitted', () => {
  const minimal = toFeedProduct({ sku: 'A', name: 'N', urlKey: 's' }, { settings });
  assert.equal(hasUndefined(minimal), false);
  const full = toFeedProduct({
    ...base, brand: 'b', images: [{ url: 'https://x/1.jpg' }], description: 'd',
  }, { settings });
  assert.equal(hasUndefined(full), false);
  for (const v of Object.values(full)) assert.notEqual(v, undefined);
});

const books = [
  { priceBookId: 'base' },
  { priceBookId: 'vip', derivedFrom: 'base', adjustPercent: -15 },
  { priceBookId: 'eu' },
];

test('toFeedPrices: explicit and derived with round2', () => {
  const out = toFeedPrices({ sku: 'A1', prices: [{ priceBookId: 'base', regular: 14.99 }] }, { settings, priceBooks: books });
  assert.deepEqual(out, [
    { sku: 'P-A1', priceBookId: 'base', regular: 14.99 },
    { sku: 'P-A1', priceBookId: 'vip', regular: 12.74 },
  ]);
});

test('toFeedPrices: explicit overrides derived; string numbers coerced', () => {
  const out = toFeedPrices({
    sku: 'A1', prices: [{ priceBookId: 'base', regular: '10' }, { priceBookId: 'vip', regular: 7 }],
  }, { settings, priceBooks: books });
  assert.deepEqual(out.map((p) => [p.priceBookId, p.regular]), [['base', 10], ['vip', 7]]);
});

test('toFeedPrices: derived without adjustPercent equals parent; no prices yields nothing', () => {
  const b = [{ priceBookId: 'base' }, { priceBookId: 'copy', derivedFrom: 'base' }];
  assert.equal(toFeedPrices({ sku: 'A', prices: [{ priceBookId: 'base', regular: 3 }] }, { settings, priceBooks: b })[1].regular, 3);
  assert.deepEqual(toFeedPrices({ sku: 'A' }, { settings, priceBooks: books }), []);
  assert.deepEqual(toFeedPrices({ sku: 'A', prices: [{ priceBookId: 'eu', regular: 'abc' }] }, { settings, priceBooks: books }), []);
});

test('toFeedPriceBooks: only id, name, currency', () => {
  assert.deepEqual(
    toFeedPriceBooks([{
      priceBookId: 'a', name: 'A', currency: 'USD', derivedFrom: 'x', adjustPercent: 1, shopperGroup: 'g',
    }]),
    [{ priceBookId: 'a', name: 'A', currency: 'USD' }],
  );
});

test('toFeedMetadata: shape', () => {
  const out = toFeedMetadata([{
    code: 'brand', label: 'Brand', dataType: 'TEXT', visibleIn: ['SEARCH_RESULTS'], filterable: true, searchable: false, sortable: false,
  }], { settings });
  assert.deepEqual(out, [{
    code: 'brand',
    source: { locale: 'en-US' },
    label: 'Brand',
    dataType: 'TEXT',
    visibleIn: ['SEARCH_RESULTS'],
    filterable: true,
    searchable: false,
    sortable: false,
  }]);
});

test('hashOf: stable sha1 and sensitive to change', () => {
  assert.equal(hashOf({ a: 1 }), hashOf({ a: 1 }));
  assert.notEqual(hashOf({ a: 1 }), hashOf({ a: 2 }));
  assert.match(hashOf('x'), /^[0-9a-f]{40}$/);
});

const books2 = [{ priceBookId: 'guest' }, { priceBookId: 'member', derivedFrom: 'guest', adjustPercent: -15 }];
const guest = (regular) => [{ priceBookId: 'guest', regular }];

const coffee = {
  sku: 'COF-CD',
  name: 'Classic Dark',
  urlKey: 'classic-dark',
  status: 'ENABLED',
  brand: 'Frescopa',
  category: 'Coffee',
  description: 'Dark roast.',
  images: [{ url: 'https://x/cd.jpg' }],
  options: [
    {
      code: 'size', label: 'Size', type: 'CONFIGURABLE', values: [{ id: '12', label: '12 oz' }, { id: '2lb', label: '2 lb' }],
    },
    {
      code: 'grind', label: 'Grind', type: 'CONFIGURABLE', values: [{ id: 'wb', label: 'Whole bean' }, { id: 'dr', label: 'Drip' }],
    },
  ],
  variants: [
    {
      sku: 'COF-CD-12-WB', name: 'Classic Dark 12 oz Whole bean', urlKey: 'classic-dark-12-wb', status: 'ENABLED', optionValues: { size: '12', grind: 'wb' }, prices: guest(14),
    },
    {
      sku: 'COF-CD-2LB-DR', name: 'Classic Dark 2 lb Drip', urlKey: 'classic-dark-2lb-dr', status: 'ENABLED', optionValues: { size: '2lb', grind: 'dr' }, prices: guest(40), description: 'Own text.',
    },
  ],
};

test('toFeedProducts: simple product stays a single product without configurations or links', () => {
  const out = toFeedProducts(base, { settings });
  assert.deepEqual(out, [toFeedProduct(base, { settings })]);
  assert.equal('configurations' in out[0], false);
  assert.equal('links' in out[0], false);
});

test('toFeedProducts: two-axis coffee expands to a parent with configurations and VARIANT_OF children', () => {
  const [parent, ...kids] = toFeedProducts(coffee, { settings });
  assert.equal(parent.sku, 'P-COF-CD');
  assert.equal('links' in parent, false);
  assert.deepEqual(parent.configurations, [
    {
      attributeCode: 'size',
      label: 'Size',
      type: 'CONFIGURABLE',
      defaultVariantReferenceId: 'COF-CD-size-12',
      values: [
        { variantReferenceId: 'COF-CD-size-12', label: '12 oz' },
        { variantReferenceId: 'COF-CD-size-2lb', label: '2 lb' },
      ],
    },
    {
      attributeCode: 'grind',
      label: 'Grind',
      type: 'CONFIGURABLE',
      defaultVariantReferenceId: 'COF-CD-grind-wb',
      values: [
        { variantReferenceId: 'COF-CD-grind-wb', label: 'Whole bean' },
        { variantReferenceId: 'COF-CD-grind-dr', label: 'Drip' },
      ],
    },
  ]);
  assert.equal(kids.length, 2);
  assert.equal(kids[0].sku, 'P-COF-CD-12-WB');
  assert.deepEqual(kids[0].links, [{ type: 'VARIANT_OF', sku: 'P-COF-CD' }]);
  assert.ok(kids.every((k) => Array.isArray(k.visibleIn) && k.visibleIn.length === 0), 'variants are not visible on their own');
  assert.deepEqual(parent.visibleIn, ['CATALOG', 'SEARCH']);
  assert.deepEqual(kids[0].attributes, [
    { code: 'brand', values: ['Frescopa'] },
    { code: 'category', values: ['Coffee'] },
    { code: 'size', values: ['12 oz'], variantReferenceId: 'COF-CD-size-12' },
    { code: 'grind', values: ['Whole bean'], variantReferenceId: 'COF-CD-grind-wb' },
  ]);
  assert.equal(kids[0].description, 'Dark roast.');
  assert.deepEqual(kids[0].images, [{ url: 'https://x/cd.jpg', roles: ['BASE', 'SMALL', 'THUMBNAIL'] }]);
  assert.equal(kids[1].description, 'Own text.');
  assert.equal(hasUndefined(parent) || kids.some(hasUndefined), false);
});

test('toFeedProducts: colour-swatch product keeps colorHex and uses SWATCH type', () => {
  const kettle = {
    sku: 'KTL-X',
    name: 'Kettle',
    urlKey: 'kettle',
    status: 'ENABLED',
    options: [{
      code: 'color', label: 'Color', type: 'SWATCH', values: [{ id: 'CRM', label: 'Cream', colorHex: '#F5EBDD' }, { id: 'SLT', label: 'Slate', colorHex: '#4A545C' }],
    }],
    variants: [
      {
        sku: 'KTL-X-CRM', name: 'Kettle Cream', urlKey: 'kettle-cream', status: 'ENABLED', optionValues: { color: 'CRM' }, prices: guest(50), images: [{ url: 'https://x/crm.jpg' }],
      },
    ],
  };
  const [parent, kid] = toFeedProducts(kettle, { settings });
  assert.equal(parent.configurations[0].type, 'SWATCH');
  assert.deepEqual(parent.configurations[0].values[1], { variantReferenceId: 'KTL-X-color-SLT', label: 'Slate', colorHex: '#4A545C' });
  assert.deepEqual(kid.images, [{ url: 'https://x/crm.jpg', roles: ['BASE', 'SMALL', 'THUMBNAIL'] }]);
  assert.deepEqual(kid.attributes, [{ code: 'color', values: ['Cream'], variantReferenceId: 'KTL-X-color-CRM' }]);
});

test('toFeedPrices: configurable parent is skipped; variants get guest and derived member prices', () => {
  const out = toFeedPrices(coffee, { settings, priceBooks: books2 });
  assert.deepEqual(out, [
    { sku: 'P-COF-CD-12-WB', priceBookId: 'guest', regular: 14 },
    { sku: 'P-COF-CD-12-WB', priceBookId: 'member', regular: 11.9 },
    { sku: 'P-COF-CD-2LB-DR', priceBookId: 'guest', regular: 40 },
    { sku: 'P-COF-CD-2LB-DR', priceBookId: 'member', regular: 34 },
  ]);
  assert.equal(out.some((p) => p.sku === 'P-COF-CD'), false);
});

const saleBooks = [
  { priceBookId: 'guest' },
  { priceBookId: 'member', derivedFrom: 'guest', adjustPercent: -15 },
];
const saleData = (salePrice) => ({
  sku: 'S1',
  prices: [{
    priceBookId: 'guest', regular: 20, salePrice, saleStart: '2026-11-16', saleEnd: '2026-12-31',
  }],
});
const priceOf = (out, book) => out.find((p) => p.priceBookId === book);

test('toFeedPrices: sale becomes a discount priced at the sale price only inside its window (inclusive)', () => {
  const ctx = (asOf) => ({ settings, priceBooks: saleBooks, asOf });
  assert.equal(priceOf(toFeedPrices(saleData(16), ctx('2026-11-15')), 'guest').discounts, undefined);
  assert.deepEqual(priceOf(toFeedPrices(saleData(16), ctx('2026-11-16')), 'guest').discounts, [{ code: 'seasonal_sale', price: 16 }]);
  assert.equal(priceOf(toFeedPrices(saleData(16), ctx('2026-12-31')), 'guest').discounts.length, 1);
  assert.equal(priceOf(toFeedPrices(saleData(16), ctx('2027-01-01')), 'guest').discounts, undefined);
});

test('toFeedPrices: member never stacks; the lower of sale and member price wins', () => {
  const ctx = { settings, priceBooks: saleBooks, asOf: '2026-11-20' };
  // member regular is 17; a 15% sale (17) ties it, a 20% sale (16) beats it, a 10% sale (18) loses
  assert.equal(priceOf(toFeedPrices(saleData(17), ctx), 'member').discounts, undefined);
  assert.deepEqual(priceOf(toFeedPrices(saleData(16), ctx), 'member').discounts, [{ code: 'seasonal_sale', price: 16 }]);
  assert.equal(priceOf(toFeedPrices(saleData(18), ctx), 'member').discounts, undefined);
  assert.equal(priceOf(toFeedPrices(saleData(16), ctx), 'member').regular, 17);
});

test('toFeedProduct: multi-value attributes keep every value and skip empty ones', () => {
  const p = toFeedProduct({ ...base, attributes: [{ code: 'o', values: ['a', 'b'] }, { code: 'e', values: [] }, { code: 's', value: 'x' }] }, { settings });
  assert.deepEqual(p.attributes, [{ code: 'o', values: ['a', 'b'] }, { code: 's', values: ['x'] }]);
});

test('toFeedProducts: extra locales reuse the sku with the localized text and option labels', () => {
  const data = {
    ...base,
    name: 'Alpha',
    options: [{
      code: 'size', label: 'Size', type: 'CONFIGURABLE', values: [{ id: 'a', label: 'Big' }],
    }],
    localizations: [{ locale: 'es-US', name: 'Alfa', category: 'Café' }],
    variants: [{
      sku: 'A1-B',
      name: 'Alpha Big',
      urlKey: 'alpha-big',
      optionValues: { size: 'a' },
      prices: [],
      localizations: [{ locale: 'es-US', name: 'Alfa Grande', optionLabels: [{ code: 'size', label: 'Grande' }] }],
    }],
  };
  assert.equal(toFeedProducts(data, { settings }).length, 2);
  const out = toFeedProducts(data, { settings, locales: ['en-US', 'es-US'] });
  assert.equal(out.length, 4);
  const es = out.filter((p) => p.source.locale === 'es-US');
  assert.deepEqual(es.map((p) => p.sku), ['P-A1', 'P-A1-B']);
  assert.equal(es[0].name, 'Alfa');
  assert.equal(es[0].configurations[0].values[0].label, 'Grande');
  assert.deepEqual(es[1].attributes.find((a) => a.code === 'size').values, ['Grande']);
  assert.equal(toFeedMetadata([{ code: 'x', label: 'X' }], { settings, locales: ['en-US', 'es-US'] }).length, 2);
});
