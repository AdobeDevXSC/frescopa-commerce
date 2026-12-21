#!/usr/bin/env node
// Deletes explicit SKUs (prices in every demo price book, then the products) from the ACO tenant.
// Dry run unless --yes is passed; nothing else in the tenant is touched.
//
//   npm run delete-skus                       the two retired B2B SKUs (FRS-TMP-GRD-CB, FRS-BRW-BAT-12)
//   npm run delete-skus -- --skus=FRS-A,FRS-B --locales=en-US,es-US --yes
import { createClient, consoleLogger, LogLevel } from '@adobe-commerce/aco-ts-sdk';
import { acoConfig, parseArgs } from '../lib/config.mjs';
import { loadCatalog } from '../lib/catalog.mjs';
import { sendInBatches } from '../lib/batch.mjs';
import { localesFor } from './sync.mjs';

export const RETIRED_SKUS = ['FRS-TMP-GRD-CB', 'FRS-BRW-BAT-12'];

const HELP = `Usage: npm run delete-skus -- [--skus=FRS-A,FRS-B] [--locales=en-US,es-US] [--source=da|local] [--yes]
  default SKUs: ${RETIRED_SKUS.join(', ')}
  without --yes this is a dry run: it lists what would be deleted and calls nothing`;

// Builds the delete payloads: one price per SKU and price book, one product per SKU and locale.
export function deletePlan({
  skus, priceBookIds, locales, skuPrefix,
}) {
  const bad = skus.filter((s) => !s.startsWith(skuPrefix));
  if (bad.length) throw new Error(`Refusing to delete SKUs without the demo prefix "${skuPrefix}": ${bad.join(', ')}`);
  return {
    prices: skus.flatMap((sku) => priceBookIds.map((priceBookId) => ({ sku, priceBookId }))),
    products: skus.flatMap((sku) => locales.map((locale) => ({ sku, source: { locale } }))),
  };
}

async function main() {
  const args = parseArgs();
  if (args.help) { console.log(HELP); return; }
  const catalog = await loadCatalog({ source: args.source, dir: args['seed-dir'] });
  const { settings, priceBooks } = catalog;
  const skus = typeof args.skus === 'string' ? args.skus.split(',').map((s) => s.trim()).filter(Boolean) : RETIRED_SKUS;
  const plan = deletePlan({
    skus, priceBookIds: priceBooks.map((b) => b.priceBookId), locales: localesFor(settings, args.locales), skuPrefix: settings.skuPrefix,
  });
  const dryRun = !args.yes;
  console.log(`${dryRun ? 'Dry run: would delete' : 'Deleting'} ${plan.prices.length} prices and ${plan.products.length} products:`);
  plan.products.forEach((p) => console.log(`  - ${p.sku} (${p.source.locale})`));
  if (dryRun) { console.log('Pass --yes to delete.'); return; }

  const cfg = acoConfig();
  const client = createClient({
    credentials: { clientId: cfg.clientId, clientSecret: cfg.clientSecret },
    tenantId: cfg.tenantId,
    region: cfg.region,
    environment: cfg.environment,
    timeoutMs: 30000,
    logger: consoleLogger(LogLevel.ERROR),
  });
  await sendInBatches('prices (delete)', plan.prices, (b) => client.deletePrices(b));
  await sendInBatches('products (delete)', plan.products, (b) => client.deleteProducts(b));
  console.log('Done. Ingestion is asynchronous; the SKUs disappear after a few minutes.');
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
