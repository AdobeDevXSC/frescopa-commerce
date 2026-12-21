// Validates the whole catalog: each product against the schema (da-sc-sdk), plus cross-document rules
// the form editor cannot check (duplicate SKUs/URL keys, unknown price books or attribute codes, settings).
import { validateData, validateSchema } from '@adobe/da-sc-sdk';
import { isConfigurable } from './mapping.mjs';

const RESERVED_ATTRS = new Set(['brand', 'category']);

// Configurable-product rules the JSON schema cannot express.
function validateVariants({
  path, data, add, errors, warnings, bookIds, metaCodes, seenSku, seenUrlKey,
}) {
  const options = data.options || [];
  const variants = data.variants || [];
  if (!variants.length) { add(errors, path, 'options are defined but there are no variants'); return; }
  if (!options.length) { add(errors, path, 'variants are defined but there are no options'); return; }
  if ((data.prices || []).length) add(errors, path, 'a configurable product cannot have prices; price its variants instead');

  const valueIds = new Map();
  for (const o of options) {
    if (!metaCodes.has(o.code)) add(errors, path, `option "${o.code}" has no row in settings › metadata`);
    if (valueIds.has(o.code)) add(errors, path, `duplicate option code "${o.code}"`);
    const ids = new Set();
    for (const v of o.values || []) {
      if (ids.has(String(v.id))) add(errors, path, `option "${o.code}": duplicate value id "${v.id}"`);
      ids.add(String(v.id));
      if (o.type === 'SWATCH' && !v.colorHex) add(errors, path, `option "${o.code}" (SWATCH): value "${v.id}" needs a colorHex`);
    }
    valueIds.set(o.code, ids);
  }

  const combos = new Map();
  variants.forEach((v, i) => {
    const where = `${path}/variants/${i}`;
    if (seenSku.has(v.sku)) add(errors, where, `duplicate sku "${v.sku}" (also in ${seenSku.get(v.sku)})`);
    seenSku.set(v.sku, where);
    if (v.urlKey) {
      if (seenUrlKey.has(v.urlKey)) add(errors, where, `duplicate urlKey "${v.urlKey}" (also in ${seenUrlKey.get(v.urlKey)})`);
      seenUrlKey.set(v.urlKey, where);
    }
    const chosen = v.optionValues || {};
    for (const code of Object.keys(chosen)) {
      if (!valueIds.has(code)) add(errors, where, `optionValues key "${code}" is not in options`);
      else if (!valueIds.get(code).has(String(chosen[code]))) add(errors, where, `option "${code}" has no value "${chosen[code]}"`);
    }
    for (const code of valueIds.keys()) {
      if (!(code in chosen)) add(errors, where, `optionValues is missing option "${code}"`);
    }
    const key = [...valueIds.keys()].map((c) => `${c}=${chosen[c]}`).join('|');
    if (combos.has(key)) add(errors, where, `option combination ${key} is already used by variant ${combos.get(key)}`);
    combos.set(key, v.sku);
    if (!(v.prices || []).length) add(errors, where, 'at least one price is required');
    for (const p of v.prices || []) {
      if (!bookIds.has(p.priceBookId)) add(errors, where, `price book "${p.priceBookId}" is not in settings › price-books`);
    }
    for (const a of v.attributes || []) {
      if (a?.code && !metaCodes.has(a.code)) add(errors, where, `attribute "${a.code}" has no row in settings › metadata`);
    }
    validateExtras({
      doc: v, where, add, errors, metaCodes,
    });
  });
  for (const o of options) {
    for (const v of o.values || []) {
      if (!variants.some((x) => String(x.optionValues?.[o.code]) === String(v.id))) {
        add(warnings, path, `option "${o.code}" value "${v.id}" is not used by any variant`);
      }
    }
  }
}

// Sale fields and localizations of one product or variant (`doc`), reported at `where`.
function validateExtras({
  doc, where, add, errors, metaCodes,
}) {
  for (const p of doc.prices || []) {
    if (p.salePrice !== undefined && !(p.salePrice < p.regular)) add(errors, where, `salePrice ${p.salePrice} must be below the regular price ${p.regular}`);
    if (p.saleStart && p.saleEnd && p.saleStart > p.saleEnd) add(errors, where, `saleStart ${p.saleStart} is after saleEnd ${p.saleEnd}`);
    if ((p.saleStart || p.saleEnd || p.discountPct !== undefined) && p.salePrice === undefined) add(errors, where, 'sale dates need a salePrice');
  }
  const seen = new Set();
  for (const l of doc.localizations || []) {
    if (seen.has(l.locale)) add(errors, where, `duplicate localization "${l.locale}"`);
    seen.add(l.locale);
    for (const a of l.attributes || []) {
      if (a?.code && !metaCodes.has(a.code)) add(errors, `${where} (${l.locale})`, `attribute "${a.code}" has no row in settings › metadata`);
    }
  }
}

export function validateCatalog({
  schema, products, settings, priceBooks, metadata,
}) {
  const errors = [];
  const warnings = [];
  const add = (list, where, message) => list.push({ where, message });

  const { valid: schemaOk, schemaIssues } = validateSchema({ schema });
  if (!schemaOk) schemaIssues.forEach((i) => add(errors, 'schema', `${i.schemaPath}: ${i.message}`));

  if (!settings.locale) add(errors, 'settings', 'locale is required');
  if (!priceBooks.length) add(errors, 'settings › price-books', 'at least one price book is required');
  if (settings.defaultPriceBookId && !priceBooks.some((b) => b.priceBookId === settings.defaultPriceBookId)) {
    add(errors, 'settings', `defaultPriceBookId "${settings.defaultPriceBookId}" is not in price-books`);
  }
  if (!settings.catalogViewId) add(warnings, 'settings', 'catalogViewId is empty: create a catalog view in ACO, then set it (needed by verify and the storefront)');
  const bookIds = new Set(priceBooks.map((b) => b.priceBookId));
  for (const b of priceBooks) {
    if (b.derivedFrom && !bookIds.has(b.derivedFrom)) add(errors, `price-books › ${b.priceBookId}`, `derivedFrom "${b.derivedFrom}" does not exist`);
  }
  const metaCodes = new Set(metadata.map((m) => m.code));
  for (const code of RESERVED_ATTRS) {
    if (!metaCodes.has(code)) add(warnings, 'settings › metadata', `"${code}" has no metadata row; it will not be filterable or searchable`);
  }

  const seenSku = new Map();
  const seenUrlKey = new Map();
  for (const { path, data } of products) {
    const result = validateData({ schema, data });
    for (const [pointer, e] of Object.entries(result.errors || {})) add(errors, `${path}${pointer.replace(/^\/data/, '')}`, e.message);
    if (data.sku) {
      if (seenSku.has(data.sku)) add(errors, path, `duplicate sku "${data.sku}" (also in ${seenSku.get(data.sku)})`);
      seenSku.set(data.sku, path);
    }
    if (data.urlKey) {
      if (seenUrlKey.has(data.urlKey)) add(errors, path, `duplicate urlKey "${data.urlKey}" (also in ${seenUrlKey.get(data.urlKey)})`);
      seenUrlKey.set(data.urlKey, path);
    }
    for (const p of data.prices || []) {
      if (!bookIds.has(p.priceBookId)) add(errors, path, `price book "${p.priceBookId}" is not in settings › price-books`);
    }
    if (!isConfigurable(data) && !(data.prices || []).length) add(errors, path, 'at least one price is required');
    for (const a of data.attributes || []) {
      if (a?.code && !metaCodes.has(a.code)) add(errors, path, `attribute "${a.code}" has no row in settings › metadata`);
    }
    validateExtras({
      doc: data, where: path, add, errors, metaCodes,
    });
    if (isConfigurable(data) || (data.options || []).length) {
      validateVariants({
        path, data, add, errors, warnings, bookIds, metaCodes, seenSku, seenUrlKey,
      });
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}
