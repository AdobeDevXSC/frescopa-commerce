import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deletePlan, RETIRED_SKUS } from '../bin/delete-skus.mjs';

test('deletePlan: prices per book, products per locale; refuses SKUs outside the demo prefix', () => {
  const plan = deletePlan({
    skus: RETIRED_SKUS, priceBookIds: ['guest', 'member'], locales: ['en-US'], skuPrefix: 'FRS-',
  });
  assert.equal(plan.prices.length, 4);
  assert.deepEqual(plan.products, [
    { sku: 'FRS-TMP-GRD-CB', source: { locale: 'en-US' } },
    { sku: 'FRS-BRW-BAT-12', source: { locale: 'en-US' } },
  ]);
  assert.throws(() => deletePlan({
    skus: ['OTHER-1'], priceBookIds: ['guest'], locales: ['en-US'], skuPrefix: 'FRS-',
  }), /demo prefix/);
});
