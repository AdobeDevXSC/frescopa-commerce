#!/usr/bin/env node
// Syncs the demo catalog to an Adobe Commerce Optimizer tenant:
// product metadata → price books → products → prices, only what changed since the last run.
import { createClient, consoleLogger, LogLevel } from '@adobe-commerce/aco-ts-sdk';
import { acoConfig, loadSchema, parseArgs } from '../lib/config.mjs';
import { loadCatalog } from '../lib/catalog.mjs';
import { validateCatalog } from '../lib/validate.mjs';
import {
  toFeedProducts, toFeedPrices, toFeedPriceBooks, toFeedMetadata, hashOf,
} from '../lib/mapping.mjs';
import { readState, writeState, diff } from '../lib/state.mjs';
import { sendInBatches } from '../lib/batch.mjs';
import { printReport } from './validate.mjs';

const HELP = `Usage: npm run sync -- [--source=da|local] [--dry-run] [--prune] [--force] [--locales=en-US,es-US] [--as-of=YYYY-MM-DD]
  --dry-run  show what would change; no calls to ACO (credentials optional)
  --locales  catalog locales to send (default: settings › locales, else the base locale only)
  --as-of    date used to decide which sales are active (default: today)
  --prune    delete demo SKUs, prices, price books and attributes that are no longer in the catalog
  --force    resend everything, ignoring demo/.state/<tenant>.json`;

// Locales to send: --locales wins, then settings › locales (comma list), then the base locale.
export function localesFor(settings, override) {
  const raw = typeof override === 'string' ? override : settings.locales;
  const list = String(raw || '').split(',').map((l) => l.trim()).filter(Boolean);
  return [settings.locale, ...list.filter((l) => l !== settings.locale)];
}

// Key of a product record: the SKU for the base locale, "sku|locale" for the others.
export const productKey = (sku, locale, base) => (locale === base ? sku : `${sku}|${locale}`);

export function buildFeeds(catalog, { locales, asOf } = {}) {
  const base = catalog.settings.locale;
  const ctx = {
    settings: catalog.settings, priceBooks: catalog.priceBooks, locales: locales || localesFor(catalog.settings), asOf,
  };
  const products = catalog.products.flatMap(({ data }) => toFeedProducts(data, ctx));
  const prices = catalog.products.flatMap(({ data }) => toFeedPrices(data, ctx));
  return {
    metadata: toFeedMetadata(catalog.metadata, ctx).map((m) => ({
      key: productKey(m.code, m.source.locale, base), hash: hashOf(m), value: m,
    })),
    priceBooks: toFeedPriceBooks(catalog.priceBooks).map((b) => ({ key: b.priceBookId, hash: hashOf(b), value: b })),
    products: products.map((p) => ({ key: productKey(p.sku, p.source.locale, base), hash: hashOf(p), value: p })),
    prices: prices.map((p) => ({ key: `${p.sku}|${p.priceBookId}`, hash: hashOf(p), value: p })),
  };
}

const hashes = (items) => Object.fromEntries(items.map((i) => [i.key, i.hash]));

async function main() {
  const args = parseArgs();
  if (args.help) { console.log(HELP); return; }
  const dryRun = Boolean(args['dry-run']);

  const catalog = await loadCatalog({ source: args.source, dir: args['seed-dir'] });
  const check = validateCatalog({ schema: loadSchema(), ...catalog });
  printReport(check, catalog);
  if (!check.ok) { process.exitCode = 1; return; }

  const { locale } = catalog.settings;
  const tenantId = process.env.ACO_TENANT_ID || (dryRun ? 'dry-run' : acoConfig().tenantId);
  const state = readState(tenantId);
  const locales = localesFor(catalog.settings, args.locales);
  const feeds = buildFeeds(catalog, { locales, asOf: typeof args['as-of'] === 'string' ? args['as-of'] : undefined });
  const opts = { force: Boolean(args.force) };
  const plan = Object.fromEntries(Object.entries(feeds).map(([k, items]) => [k, diff(state[k], items, opts)]));

  console.log(`\nTenant ${tenantId}${dryRun ? ' (dry run)' : ''}, locales ${locales.join(', ')}:`);
  for (const [k, d] of Object.entries(plan)) {
    console.log(`  ${k.padEnd(10)} ${d.changed.length} to send, ${d.unchanged} unchanged${args.prune ? `, ${d.removedKeys.length} to delete` : ''}`);
  }
  if (dryRun) {
    plan.products.changed.forEach((p) => {
      const v = p.configurations ? `  [configurable: ${p.configurations.map((c) => `${c.attributeCode}×${c.values.length}`).join(', ')}]` : '';
      const link = p.links?.find((l) => l.type === 'VARIANT_OF');
      console.log(`    ~ ${p.sku}  ${p.name}${v}${link ? `  [VARIANT_OF ${link.sku}]` : ''}`);
    });
    if (args.prune) plan.products.removedKeys.forEach((sku) => console.log(`    - ${sku}`));
    return;
  }

  const cfg = acoConfig();
  const client = createClient({
    credentials: { clientId: cfg.clientId, clientSecret: cfg.clientSecret },
    tenantId: cfg.tenantId,
    region: cfg.region,
    environment: cfg.environment,
    timeoutMs: 30000,
    logger: consoleLogger(args.debug ? LogLevel.DEBUG : LogLevel.ERROR),
  });
  const save = (k) => {
    state[k] = hashes(feeds[k]);
    writeState(tenantId, state);
  };

  // Metadata first: ACO needs attribute metadata before products reference the attributes.
  if (plan.metadata.changed.length) await sendInBatches('metadata', plan.metadata.changed, (b) => client.createProductMetadata(b));
  save('metadata');
  if (plan.priceBooks.changed.length) await sendInBatches('price books', plan.priceBooks.changed, (b) => client.createPriceBooks(b));
  save('priceBooks');

  // New SKUs are created; SKUs seen in a previous run are updated.
  const known = new Set(Object.keys(state.products || {}));
  const keyOf = (p) => productKey(p.sku, p.source.locale, locale);
  const fresh = plan.products.changed.filter((p) => !known.has(keyOf(p)));
  const existing = plan.products.changed.filter((p) => known.has(keyOf(p)));
  if (fresh.length) await sendInBatches('products (create)', fresh, (b) => client.createProducts(b));
  if (existing.length) await sendInBatches('products (update)', existing, (b) => client.updateProducts(b));
  save('products');
  if (plan.prices.changed.length) await sendInBatches('prices', plan.prices.changed, (b) => client.createPrices(b));
  save('prices');

  if (args.prune) {
    const gonePrices = plan.prices.removedKeys.map((k) => { const [sku, priceBookId] = k.split('|'); return { sku, priceBookId }; });
    if (gonePrices.length) await sendInBatches('prices (delete)', gonePrices, (b) => client.deletePrices(b));
    const goneSkus = plan.products.removedKeys.map((k) => { const [sku, l] = k.split('|'); return { sku, source: { locale: l || locale } }; });
    if (goneSkus.length) await sendInBatches('products (delete)', goneSkus, (b) => client.deleteProducts(b));
    const goneBooks = plan.priceBooks.removedKeys.map((priceBookId) => ({ priceBookId }));
    if (goneBooks.length) await sendInBatches('price books (delete)', goneBooks, (b) => client.deletePriceBooks(b));
    const goneMeta = plan.metadata.removedKeys.map((k) => { const [code, l] = k.split('|'); return { code, source: { locale: l || locale } }; });
    if (goneMeta.length) await sendInBatches('metadata (delete)', goneMeta, (b) => client.deleteProductMetadata(b));
  }
  console.log('\nDone. Ingestion is asynchronous: allow a few minutes, then run "npm run verify".');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
