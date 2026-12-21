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

export function toFeedProduct(data, { settings }) {
  const attributes = [];
  if (data.brand) attributes.push({ code: 'brand', values: [data.brand] });
  if (data.category) attributes.push({ code: 'category', values: [data.category] });
  for (const a of data.attributes || []) {
    if (a?.code && a.value !== undefined && a.value !== '') attributes.push({ code: a.code, values: [String(a.value)] });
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

// ACO configurations[] for a parent: one entry per option, one value per option value.
function toConfigurations(data) {
  return (data.options || []).map((o) => ({
    attributeCode: o.code,
    label: o.label,
    type: o.type || 'CONFIGURABLE',
    defaultVariantReferenceId: variantReferenceId(data.sku, o.code, o.values[0].id),
    values: o.values.map((v) => ({
      variantReferenceId: variantReferenceId(data.sku, o.code, v.id),
      label: v.label,
      ...(v.colorHex ? { colorHex: v.colorHex } : {}),
    })),
  }));
}

// A variant is a separate ACO product that inherits what it omits from the parent and links back with VARIANT_OF.
function toFeedVariant(parent, variant, ctx) {
  const merged = {
    brand: parent.brand,
    category: parent.category,
    description: parent.description,
    shortDescription: parent.shortDescription,
    visibleIn: parent.visibleIn,
    images: parent.images,
    ...variant,
  };
  delete merged.optionValues;
  const out = toFeedProduct(merged, ctx);
  const optionAttrs = Object.entries(variant.optionValues || {}).map(([code, id]) => {
    const value = (optionOf(parent, code)?.values || []).find((v) => String(v.id) === String(id));
    return { code, values: [value?.label ?? String(id)], variantReferenceId: variantReferenceId(parent.sku, code, id) };
  });
  out.attributes = [...(out.attributes || []), ...optionAttrs];
  out.links = [{ type: 'VARIANT_OF', sku: prefixed(ctx.settings.skuPrefix, parent.sku) }];
  return out;
}

// Expands one catalog document into the ACO products it produces: [simple] or [parent, ...variants].
export function toFeedProducts(data, ctx) {
  if (!isConfigurable(data)) return [toFeedProduct(data, ctx)];
  const parent = toFeedProduct(data, ctx);
  parent.configurations = toConfigurations(data);
  return [parent, ...data.variants.map((v) => toFeedVariant(data, v, ctx))];
}

// Explicit prices win; books with derivedFrom + adjustPercent are computed from their parent book.
// Configurable parents carry no price (ACO rule): each variant is priced instead.
export function toFeedPrices(data, ctx) {
  if (isConfigurable(data)) return data.variants.flatMap((v) => toFeedPrices({ sku: v.sku, prices: v.prices }, ctx));
  const { settings, priceBooks } = ctx;
  const sku = prefixed(settings.skuPrefix, data.sku);
  const explicit = new Map((data.prices || []).map((p) => [p.priceBookId, Number(p.regular)]));
  const out = [];
  for (const book of priceBooks) {
    let regular = explicit.get(book.priceBookId);
    if (regular === undefined && book.derivedFrom && explicit.has(book.derivedFrom)) {
      regular = round2(explicit.get(book.derivedFrom) * (1 + (book.adjustPercent || 0) / 100));
    }
    if (regular !== undefined && !Number.isNaN(regular)) out.push({ sku, priceBookId: book.priceBookId, regular });
  }
  return out;
}

export function toFeedPriceBooks(priceBooks) {
  return priceBooks.map(({ priceBookId, name, currency }) => ({ priceBookId, name, currency }));
}

export function toFeedMetadata(metadata, { settings }) {
  return metadata.map((m) => ({
    code: m.code,
    source: { locale: settings.locale },
    label: m.label,
    dataType: m.dataType,
    visibleIn: m.visibleIn,
    filterable: m.filterable,
    searchable: m.searchable,
    sortable: m.sortable,
  }));
}

export const hashOf = (value) => createHash('sha1').update(JSON.stringify(value)).digest('hex');
