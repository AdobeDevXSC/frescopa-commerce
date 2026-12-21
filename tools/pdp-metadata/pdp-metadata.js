/* eslint-disable no-console */
// Generates metadata.json for https://www.aem.live/docs/bulk-metadata.
// One row per PDP (configurable or simple product), at /products/{urlKey}/{sku}.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const DEFAULT_ORIGIN = 'https://main--frescopa-commerce--adobedevxsc.aem.live';

const PRODUCT_FIELDS = `
  sku name urlKey shortDescription description metaTitle metaDescription metaKeyword
  lastModifiedAt inStock
  images(roles: ["image"]) { url }
  attributes(roles: []) { name value }
  ... on SimpleProductView { price { final { amount { currency value } } } }
  ... on ComplexProductView { priceRange { minimum { final { amount { currency value } } } } }`;

const VARIANTS_FIELDS = `
  variants {
    product {
      sku name inStock
      images(roles: ["image"]) { url }
      ... on SimpleProductView { price { final { amount { currency value } } } }
    }
  }`;

const COLUMNS = [
  'URL', 'title', 'description', 'keywords', 'sku', 'og:type', 'og:title', 'og:description',
  'og:url', 'og:image', 'og:image:secure_url', 'last-modified', 'json-ld',
];

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** PDP rows (configurable + simple) from the catalog source sheet. */
export function pdpProducts(csvText) {
  const rows = parseCsv(csvText);
  return rows
    .filter((r) => r.sku && r.type !== 'variant')
    .map((r) => ({
      sku: r.sku,
      urlKey: r.url_key,
      name: r.name,
      shortDescription: r.short_description,
      price: r.guest_price,
      imageFile: r.image_file,
      variants: rows.filter((v) => v.type === 'variant' && v.parent_sku === r.sku)
        .map((v) => ({
          sku: v.sku, name: v.name, price: v.guest_price, imageFile: v.image_file,
        })),
    }));
}

const isV2Image = (url = '') => /frescopa-v2--/.test(url);

/** ACO can still serve v2 image URLs; image-urls.json maps seed image files to AEM Assets URLs. */
function assetUrl(imageUrls, file, acoUrl) {
  return (!acoUrl || isV2Image(acoUrl)) && imageUrls[file] ? imageUrls[file] : acoUrl;
}

const hasPrice = (v) => v.product?.price?.final?.amount;

/** ACO has no guest prices until the catalog sync lands; use the seed sheet's guest_price then. */
function withSeedPrices(seed, p, variants, currency, imageUrls) {
  const amount = (value) => ({ final: { amount: { value: Number(value), currency } } });
  if (variants.some(hasPrice) || p?.price || p?.priceRange) {
    return {
      p,
      variants: variants.map(({ product: v }) => {
        const file = seed.variants.find((sv) => sv.sku.toLowerCase() === v.sku.toLowerCase())?.imageFile;
        return { product: { ...v, images: [{ url: assetUrl(imageUrls, file, v.images?.[0]?.url) }] } };
      }),
    };
  }
  if (seed.variants.length) {
    return {
      p,
      variants: seed.variants.filter((v) => v.price).map((v) => ({
        product: {
          sku: v.sku,
          name: v.name,
          inStock: true,
          images: [{ url: imageUrls[v.imageFile] }],
          price: amount(v.price),
        },
      })),
    };
  }
  return { p: { ...p, price: seed.price ? amount(seed.price) : undefined }, variants };
}

/** Same shape as getProductLink() in scripts/commerce.js. */
export const pdpPath = (urlKey, sku) => `/products/${urlKey}/${sku}`.toLowerCase();

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');

function clean(html = '') {
  return decode(html.replace(/<[^>]+>/g, '')).trim();
}

export function jsonLd(p, url, variants) {
  const price = p.price?.final?.amount || p.priceRange?.minimum?.final?.amount;
  const schema = {
    '@context': 'http://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description,
    image: p.image,
    offers: [],
    productID: p.sku,
    sku: p.sku,
    url,
    '@id': url,
  };
  const brand = p.attributes?.find((a) => a.name === 'brand')?.value;
  if (brand) schema.brand = { '@type': 'Brand', name: brand };
  const avail = (inStock) => (inStock ? 'http://schema.org/InStock' : 'http://schema.org/OutOfStock');
  if (variants.length > 1) {
    variants.forEach(({ product: v }) => {
      const a = v.price?.final?.amount;
      if (!a) return;
      schema.offers.push({
        '@type': 'Offer',
        name: v.name,
        image: v.images?.[0]?.url,
        price: a.value,
        priceCurrency: a.currency,
        availability: avail(v.inStock),
        sku: v.sku,
      });
    });
  } else if (price) {
    schema.offers.push({
      '@type': 'Offer', price: price.value, priceCurrency: price.currency, availability: avail(p.inStock),
    });
  }
  return JSON.stringify(schema);
}

/** Builds one bulk-metadata row. `acoProduct` is null when ACO does not have the SKU yet. */
export function buildRow(seed, acoProduct, acoVariants, origin, currency = 'USD', imageUrls = {}) {
  const { p, variants } = withSeedPrices(seed, acoProduct || {}, acoVariants, currency, imageUrls);
  const urlPath = pdpPath(p.urlKey || seed.urlKey, seed.sku);
  const url = `${origin}${urlPath}`;
  const title = decode(p.metaTitle || p.name || seed.name);
  let description = clean(p.metaDescription || p.shortDescription || seed.shortDescription
    || p.description);
  if (description.length > 200) description = `${description.slice(0, 197)}...`;
  let image = assetUrl(imageUrls, seed.imageFile, p.images?.[0]?.url) || '';
  if (image.startsWith('//')) image = `https:${image}`;
  const product = {
    ...p, name: p.name || seed.name, sku: seed.sku, image, description,
  };
  return {
    URL: urlPath,
    title,
    description,
    keywords: p.metaKeyword || '',
    sku: seed.sku,
    'og:type': 'product',
    'og:title': title,
    'og:description': description,
    'og:url': url,
    'og:image': image,
    'og:image:secure_url': image,
    'last-modified': p.lastModifiedAt || '',
    'json-ld': jsonLd(product, url, variants),
  };
}

export function toSheet(rows) {
  return {
    data: {
      total: rows.length,
      limit: rows.length,
      offset: 0,
      data: rows,
      ':colWidths': COLUMNS.map(() => 100),
    },
    ':names': ['data'],
    ':version': 3,
    ':type': 'multi-sheet',
  };
}

async function query(config, gql) {
  const res = await fetch(config['commerce-endpoint'], {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...config.headers?.all, ...config.headers?.cs },
    body: JSON.stringify({ query: gql }),
  });
  if (!res.ok) throw new Error(`ACO request failed: ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`ACO errors: ${JSON.stringify(json.errors)}`);
  return json.data;
}

async function loadConfig(arg) {
  const src = arg || path.join(root, 'config.json');
  const text = /^https?:/.test(src) ? await (await fetch(src)).text() : fs.readFileSync(src, 'utf8');
  const cfg = JSON.parse(text).public?.default;
  if (!cfg?.['commerce-endpoint']) throw new Error(`No public.default.commerce-endpoint in ${src}`);
  return cfg;
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
  const origin = (args.origin || DEFAULT_ORIGIN).replace(/\/$/, '');
  const out = args.out || path.join(here, 'metadata.json');
  const seedCsv = path.join(root, 'demo/seed/catalog/catalog-source.csv');
  const seeds = pdpProducts(fs.readFileSync(seedCsv, 'utf8'));
  const config = await loadConfig(args.config);
  const imageUrls = JSON.parse(fs.readFileSync(path.join(root, 'demo/seed/catalog/image-urls.json'), 'utf8'));
  const currency = config.analytics?.['base-currency-code'] || 'USD';

  const found = new Map();
  const variantsBySku = new Map();
  for (let i = 0; i < seeds.length; i += 20) {
    const batch = seeds.slice(i, i + 20);
    const list = batch.map((s) => `"${s.sku}"`).join(',');
    const alias = (prefix) => batch.map((s, j) => `${prefix}${j}: variants(sku: "${s.sku}") { ${VARIANTS_FIELDS} }`).join('\n');
    // eslint-disable-next-line no-await-in-loop
    const data = await query(config, `query { products(skus: [${list}]) { ${PRODUCT_FIELDS} } ${alias('v')} }`);
    data.products.forEach((p) => found.set(p.sku.toLowerCase(), p));
    batch.forEach((s, j) => variantsBySku.set(s.sku, data[`v${j}`]?.variants || []));
  }

  const rows = seeds.map((s) => buildRow(s, found.get(s.sku.toLowerCase()), variantsBySku.get(s.sku) || [], origin, currency, imageUrls));
  fs.writeFileSync(out, `${JSON.stringify(toSheet(rows), null, 2)}\n`);

  const missing = seeds.filter((s) => !found.has(s.sku.toLowerCase())).map((s) => s.sku);
  console.log(`Wrote ${rows.length} PDP rows to ${out} (${seeds.length} expected)`);
  if (missing.length) console.warn(`Not in ACO, seed-sheet fallback used for: ${missing.join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
