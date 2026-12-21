// Maps DA structured product documents (schema aco-product) to ACO SDK feed objects.
import { createHash } from 'node:crypto';

const VISIBLE = {
  CATALOG_AND_SEARCH: ['CATALOG', 'SEARCH'],
  CATALOG: ['CATALOG'],
  SEARCH: ['SEARCH'],
  HIDDEN: [],
};

export const round2 = (n) => Math.round(n * 100) / 100;
export const prefixed = (prefix, sku) => `${prefix || ''}${sku}`;

export const isConfigurable = (data) => Array.isArray(data?.variants) && data.variants.length > 0;
export const variantReferenceId = (parentSku, code, id) => `${parentSku}-${code}-${id}`;

// An attribute carries either one `value` or a multi-value `values` list.
const attributeValues = (a) => {
  if (Array.isArray(a.values) && a.values.length) return a.values.map(String).filter((v) => v !== '');
  return a.value !== undefined && a.value !== '' ? [String(a.value)] : [];
};

export function toFeedProduct(data, { settings }) {
  const attributes = [];
  if (data.brand) attributes.push({ code: 'brand', values: [data.brand] });
  if (data.category) attributes.push({ code: 'category', values: [data.category] });
  for (const a of data.attributes || []) {
    const values = a?.code ? attributeValues(a) : [];
    if (values.length) attributes.push({ code: a.code, values });
  }
  const images = (data.images || []).filter((i) => i?.url).map((img, i) => {
    const role = img.role || (i === 0 ? 'BASE' : undefined);
    const out = { url: img.url };
    if (img.label) out.label = img.label;
    if (role) out.roles = role === 'BASE' ? ['BASE', 'SMALL', 'THUMBNAIL'] : [role];
    return out;
  });
  const product = {
    sku: prefixed(settings.skuPrefix, data.sku),
    source: { locale: settings.locale },
    name: data.name,
    slug: data.urlKey,
    status: data.status || 'ENABLED',
    visibleIn: VISIBLE[data.visibleIn || 'CATALOG_AND_SEARCH'] ?? VISIBLE.CATALOG_AND_SEARCH,
  };
  if (data.description) product.description = data.description;
  if (data.shortDescription) product.shortDescription = data.shortDescription;
  const metaDescription = data.shortDescription || (data.description || '').slice(0, 160);
  product.metaTags = { title: data.name, ...(metaDescription ? { description: metaDescription } : {}) };
  if (attributes.length) product.attributes = attributes;
  if (images.length) product.images = images;
  return product;
}

const optionOf = (data, code) => (data.options || []).find((o) => o.code === code);

const localeOf = (ctx) => ctx.settings.locale;
const localesOf = (ctx) => (ctx.locales?.length ? ctx.locales : [localeOf(ctx)]);
const findLocalization = (data, locale) => (data.localizations || []).find((l) => l.locale === locale);

// Overlays a localization (name, category, descriptions, attributes by code) onto a product document.
function applyLocalization(data, loc) {
  if (!loc) return data;
  const out = { ...data };
  ['name', 'category', 'shortDescription', 'description'].forEach((f) => { if (loc[f]) out[f] = loc[f]; });
  const overlay = loc.attributes || [];
  const codes = new Set(overlay.map((a) => a.code));
  out.attributes = [...(data.attributes || []).filter((a) => !codes.has(a.code)), ...overlay];
  return out;
}

const optionLabel = (variant, code, locale) => (
  locale ? (findLocalization(variant, locale)?.optionLabels || []).find((o) => o.code === code)?.label : undefined);

// ACO configurations[] for a parent: one entry per option, one value per option value.
function toConfigurations(data, locale) {
  const labelOf = (code, v) => (data.variants || [])
    .filter((x) => String(x.optionValues?.[code]) === String(v.id))
    .map((x) => optionLabel(x, code, locale)).find(Boolean) ?? v.label;
  return (data.options || []).map((o) => ({
    attributeCode: o.code,
    label: o.label,
    type: o.type || 'CONFIGURABLE',
    defaultVariantReferenceId: variantReferenceId(data.sku, o.code, o.values[0].id),
    values: o.values.map((v) => ({
      variantReferenceId: variantReferenceId(data.sku, o.code, v.id),
      label: labelOf(o.code, v),
      ...(v.colorHex ? { colorHex: v.colorHex } : {}),
    })),
  }));
}

// A variant is a separate ACO product that inherits what it omits from the parent and links back with VARIANT_OF.
function toFeedVariant(parent, variant, ctx, locale) {
  const loc = locale === localeOf(ctx) ? undefined : locale;
  const p = applyLocalization(parent, findLocalization(parent, loc));
  const v = applyLocalization(variant, findLocalization(variant, loc));
  const merged = {
    brand: p.brand,
    category: p.category,
    description: p.description,
    shortDescription: p.shortDescription,
    visibleIn: p.visibleIn,
    images: p.images,
    ...v,
  };
  delete merged.optionValues;
  delete merged.localizations;
  const out = toFeedProduct(merged, { ...ctx, settings: { ...ctx.settings, locale } });
  const optionAttrs = Object.entries(variant.optionValues || {}).map(([code, id]) => {
    const value = (optionOf(parent, code)?.values || []).find((x) => String(x.id) === String(id));
    return {
      code,
      values: [optionLabel(variant, code, loc) ?? value?.label ?? String(id)],
      variantReferenceId: variantReferenceId(parent.sku, code, id),
    };
  });
  out.attributes = [...(out.attributes || []), ...optionAttrs];
  out.links = [{ type: 'VARIANT_OF', sku: prefixed(ctx.settings.skuPrefix, parent.sku) }];
  // An empty visibleIn keeps the variant out of listings and search; it is reached through its parent.
  out.visibleIn = [];
  return out;
}

function toFeedProductsIn(data, ctx, locale) {
  const loc = locale === localeOf(ctx) ? undefined : locale;
  const lctx = { ...ctx, settings: { ...ctx.settings, locale } };
  const localized = applyLocalization(data, findLocalization(data, loc));
  if (!isConfigurable(data)) return [toFeedProduct(localized, lctx)];
  const parent = toFeedProduct(localized, lctx);
  parent.configurations = toConfigurations(data, loc);
  return [parent, ...data.variants.map((v) => toFeedVariant(data, v, ctx, locale))];
}

// Expands one catalog document into the ACO products it produces, per locale: [simple] or [parent, ...variants].
// ctx.locales lists the locales to emit (default: settings.locale); a locale without a localization is skipped.
export function toFeedProducts(data, ctx) {
  const primary = localeOf(ctx);
  return localesOf(ctx).flatMap((locale) => (
    locale === primary || findLocalization(data, locale) ? toFeedProductsIn(data, ctx, locale) : []));
}

const today = () => new Date().toISOString().slice(0, 10);

// A sale is active when its price is below the regular price and ctx.asOf (YYYY-MM-DD, default today)
// falls inside saleStart..saleEnd. ACO discounts carry no dates, so the window is applied at sync time.
const activeSale = (p, regular, asOf) => (
  p?.salePrice !== undefined && p.salePrice !== null && Number(p.salePrice) < regular
  && (!p.saleStart || asOf >= p.saleStart) && (!p.saleEnd || asOf <= p.saleEnd) ? Number(p.salePrice) : undefined);

export const SALE_CODE = 'seasonal_sale';

// Explicit prices win; books with derivedFrom + adjustPercent are computed from their parent book.
// A sale lowers the final price through a discount whose price is the final sale price. A derived book (members) never stacks
// the sale on its own discount: it gets whichever final price is lower.
// Configurable parents carry no price (ACO rule): each variant is priced instead.
export function toFeedPrices(data, ctx) {
  if (isConfigurable(data)) return data.variants.flatMap((v) => toFeedPrices({ sku: v.sku, prices: v.prices }, ctx));
  const { settings, priceBooks } = ctx;
  const asOf = ctx.asOf || today();
  const sku = prefixed(settings.skuPrefix, data.sku);
  const explicit = new Map((data.prices || []).map((p) => [p.priceBookId, p]));
  const out = [];
  for (const book of priceBooks) {
    let regular;
    let sale;
    const own = explicit.get(book.priceBookId);
    if (own) {
      regular = Number(own.regular);
      sale = activeSale(own, regular, asOf);
    } else if (book.derivedFrom && explicit.has(book.derivedFrom)) {
      const parent = explicit.get(book.derivedFrom);
      regular = round2(Number(parent.regular) * (1 + (book.adjustPercent || 0) / 100));
      sale = activeSale(parent, Number(parent.regular), asOf);
      if (sale !== undefined && sale >= regular) sale = undefined;
    }
    if (regular !== undefined && !Number.isNaN(regular)) {
      const price = { sku, priceBookId: book.priceBookId, regular };
      if (sale !== undefined) price.discounts = [{ code: SALE_CODE, price: sale }];
      out.push(price);
    }
  }
  return out;
}

export function toFeedPriceBooks(priceBooks) {
  return priceBooks.map(({ priceBookId, name, currency }) => ({ priceBookId, name, currency }));
}

export function toFeedMetadata(metadata, ctx) {
  return localesOf(ctx).flatMap((locale) => metadata.map((m) => ({
    code: m.code,
    source: { locale },
    label: m.label,
    dataType: m.dataType,
    visibleIn: m.visibleIn,
    filterable: m.filterable,
    searchable: m.searchable,
    sortable: m.sortable,
  })));
}

export const hashOf = (value) => createHash('sha1').update(JSON.stringify(value)).digest('hex');
