#!/usr/bin/env node
// Builds demo/seed/catalog/catalog-source.csv from sku_image_manifest.csv (structure and images),
// catalog-overrides.csv (guest prices) and products-master.csv (names, descriptions, badge, featured).
// B2B (FRE-B2B-*) SKUs are excluded, as is any SKU that is not in the product master.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CATALOG_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seed/catalog');

export const COLUMNS = [
  'sku', 'parent_sku', 'type', 'name', 'brand', 'family', 'category', 'collection',
  'size', 'grind', 'pack', 'color', 'color_hex', 'option_label', 'url_key',
  'image_file', 'image_subject',
  'guest_price', 'short_description', 'description', 'featured', 'badge', 'notes',
];

// Fillable fields supplied by catalog-overrides.csv (built by build-catalog-overrides.mjs).
export const OVERRIDE_FIELDS = ['guest_price', 'short_description', 'description', 'notes'];

// Fills blank fields from overrides keyed by SKU; never replaces a value that is already set.
export function applyOverrides(rows, overrides) {
  const bySku = new Map(overrides.map((o) => [o.sku, o]));
  return rows.map((r) => {
    const o = bySku.get(r.sku);
    if (!o) return r;
    const out = { ...r };
    OVERRIDE_FIELDS.forEach((f) => { if (!out[f] && o[f]) out[f] = o[f]; });
    return out;
  });
}

// The product master is authoritative for customer-facing text: it replaces whatever the source holds.
export const MASTER_FIELDS = ['short_description', 'description', 'badge'];

export function applyMaster(rows, master) {
  const en = new Map(master.filter((m) => m.locale === 'en_US').map((m) => [m.sku, m]));
  return rows.map((r) => {
    const m = en.get(r.sku);
    if (!m) return r;
    const out = { ...r, notes: 'products.csv' };
    MASTER_FIELDS.forEach((f) => { if (m[f]) out[f] = m[f]; });
    out.featured = m.is_featured === 'true' ? 'true' : '';
    return out;
  });
}

export const BRANDS = {
  FRE: 'Frescopa',
  BRW: 'Brewlane',
  TMP: 'Tamperline',
  KTL: 'Kettlewright',
  STW: 'Stowaway',
};

const COFFEE = 'Coffee';
const EQUIPMENT = 'Equipment';
export const CATEGORIES = {
  COF: COFFEE,
  RSV: COFFEE,
  ORG: COFFEE,
  TEA: 'Tea',
  DRK: 'Drinkware',
  EQP: EQUIPMENT,
  GRD: EQUIPMENT,
  ESP: EQUIPMENT,
  SSB: EQUIPMENT,
  STV: EQUIPMENT,
  SCL: EQUIPMENT,
  BAT: EQUIPMENT,
  ACC: EQUIPMENT,
  STG: EQUIPMENT,
  PAN: 'Pantry & Treats',
  GFT: 'Gifts',
};

export const COLLECTIONS = { RSV: 'Reserve', ORG: 'Organic' };

export const SIZES = {
  12: '12 oz', '2LB': '2 lb', '5LB': '5 lb', 10: '10 oz', '1OZ': '1 oz', '2OZ': '2 oz', '4OZ': '4 oz',
};
export const GRINDS = { WB: 'Whole bean', DR: 'Drip', ES: 'Espresso' };
export const PACKS = { 20: '20 ct', 50: '50 ct', 100: '100 ct' };

// Placeholder hex approximations; the source data has no colour values. Pending user review.
export const COLORS = {
  CRM: { label: 'Cream', hex: '#F3EBDD' },
  SLT: { label: 'Slate', hex: '#5B6770' },
  SGE: { label: 'Sage', hex: '#9CAF88' },
  BLK: { label: 'Black', hex: '#1A1A1A' },
  FOR: { label: 'Forest', hex: '#2F5D3A' },
  SND: { label: 'Sand', hex: '#D2B48C' },
  MBK: { label: 'Matte Black', hex: '#2B2B2B' },
  BST: { label: 'Brushed Steel', hex: '#B4B8BC' },
  WHT: { label: 'White', hex: '#FFFFFF' },
  SLV: { label: 'Silver', hex: '#C0C0C0' },
};

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i += 1; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.length > 1 || r[0] !== '');
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export function toCsv(rows, columns = COLUMNS) {
  const esc = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return `${[columns, ...rows.map((r) => columns.map((c) => r[c] ?? ''))]
    .map((r) => r.map(esc).join(',')).join('\n')}\n`;
}

export function slugify(name) {
  const ascii = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return ascii.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Parses a variant suffix (the part of the SKU after the parent SKU) into option axes.
export function parseSuffix(suffix) {
  const parts = suffix.split('-');
  const [first, second] = parts;
  if (parts.length === 2 && SIZES[first] && GRINDS[second]) {
    return { size: SIZES[first], grind: GRINDS[second], label: `${SIZES[first]} / ${GRINDS[second]}` };
  }
  if (parts.length === 1 && PACKS[first]) return { pack: PACKS[first], label: PACKS[first] };
  if (parts.length === 1 && SIZES[first]) return { size: SIZES[first], label: SIZES[first] };
  if (parts.length === 1 && COLORS[first]) {
    return { color: COLORS[first].label, color_hex: COLORS[first].hex, label: COLORS[first].label };
  }
  throw new Error(`Unrecognised variant suffix "${suffix}"`);
}

// A SKU is a variant when another SKU is a strict "-" prefix of it (the longest such prefix is its parent).
export function findParent(sku, skuSet) {
  let best = null;
  for (let i = sku.indexOf('-'); i !== -1; i = sku.indexOf('-', i + 1)) {
    const candidate = sku.slice(0, i);
    if (skuSet.has(candidate)) best = candidate;
  }
  return best;
}

export function buildRows(manifest, { only } = {}) {
  const kept = manifest.filter((m) => !m.sku.startsWith('FRE-B2B-') && (!only || only.has(m.sku)));
  const skus = new Set(kept.map((m) => m.sku));
  const parents = new Set();
  kept.forEach((m) => { const p = findParent(m.sku, skus); if (p) parents.add(p); });
  const subjectByFile = {};
  kept.forEach((m) => { if (m.image_subject) subjectByFile[m.source_image_filename] = m.image_subject; });

  return kept.map((m) => {
    const [prefix, family] = m.sku.split('-');
    const parentSku = findParent(m.sku, skus);
    let type = 'simple';
    if (parentSku) type = 'variant';
    else if (parents.has(m.sku)) type = 'configurable';
    const row = {
      sku: m.sku,
      parent_sku: parentSku || '',
      type,
      name: m.name,
      brand: BRANDS[prefix],
      family,
      category: CATEGORIES[family],
      collection: COLLECTIONS[family] || '',
      url_key: slugify(m.name),
      image_file: m.source_image_filename,
      image_subject: subjectByFile[m.source_image_filename] || '',
    };
    if (!row.brand) throw new Error(`Unknown brand prefix for ${m.sku}`);
    if (!row.category) throw new Error(`Unknown family for ${m.sku}`);
    if (parentSku) {
      const opt = parseSuffix(m.sku.slice(parentSku.length + 1));
      Object.assign(row, {
        size: opt.size,
        grind: opt.grind,
        pack: opt.pack,
        color: opt.color,
        color_hex: opt.color_hex,
        option_label: opt.label,
      });
    }
    return row;
  });
}

function main() {
  const manifest = parseCsv(fs.readFileSync(path.join(CATALOG_DIR, 'sku_image_manifest.csv'), 'utf8'));
  const overridesPath = path.join(CATALOG_DIR, 'catalog-overrides.csv');
  const overrides = fs.existsSync(overridesPath) ? parseCsv(fs.readFileSync(overridesPath, 'utf8')) : [];
  const masterPath = path.join(CATALOG_DIR, 'products-master.csv');
  const master = parseCsv(fs.readFileSync(masterPath, 'utf8'));
  const only = new Set(master.map((m) => m.sku));
  const rows = applyMaster(applyOverrides(buildRows(manifest, { only }), overrides), master);
  fs.writeFileSync(path.join(CATALOG_DIR, 'catalog-source.csv'), toCsv(rows));
  const count = (t) => rows.filter((r) => r.type === t).length;
  console.log(`catalog-source.csv: ${rows.length} rows (${count('configurable')} configurable, ${count('variant')} variant, ${count('simple')} simple)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
