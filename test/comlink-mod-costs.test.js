import assert from 'node:assert/strict';
import test from 'node:test';
import { createModCostCatalog } from '../comlink-mod-costs.js';

const costs = () => ({
  statMod: [
    { id: '451', rarity: 5, slot: 2, setId: '4', tierUpRecipeTableId: 'slice5', promotionRecipeId: 'promote', promotionId: '461' },
    { id: '461', rarity: 6, slot: 2, setId: '4', tierUpRecipeTableId: 'slice6' },
    { id: '441', rarity: 4, slot: 2, setId: '4', tierUpRecipeTableId: '' },
  ],
  material: [{ id: 'MAT', nameKey: 'MAT_NAME' }, { id: 'MAT_PROMOTE', nameKey: 'PULSE_NAME' }],
  table: [
    { id: 'slice5', row: [{ key: 'STATMOD_TIER_01', value: 'first' }, { key: 'STATMOD_TIER_04', value: 'last' }] },
    { id: 'slice6', row: [{ key: 'STATMOD_TIER_01', value: 'second' }] },
  ],
  recipe: [
    { id: 'first', type: 8, ingredients: [
      { id: 'MAT', type: 7, minQuantity: 10, maxQuantity: 10 },
      { id: 'GRIND', type: 3, minQuantity: 18000, maxQuantity: 18000 },
    ] },
    { id: 'last', type: 8, ingredients: [
      { id: 'MAT', type: 7, minQuantity: 35, maxQuantity: 35 },
      { id: 'GRIND', type: 3, minQuantity: 90000, maxQuantity: 90000 },
    ] },
    { id: 'second', type: 8, ingredients: [
      { id: 'MAT', type: 7, minQuantity: 20, maxQuantity: 20 },
      { id: 'GRIND', type: 3, minQuantity: 36000, maxQuantity: 36000 },
    ] },
    { id: 'promote', type: 8, ingredients: [
      { id: 'MAT_PROMOTE', type: 7, minQuantity: 20, maxQuantity: 20 },
      { id: 'GRIND', type: 3, minQuantity: 200000, maxQuantity: 200000 },
    ] },
  ],
});

function mockComlink(t, fixture, localized = true) {
  return t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.pathname === '/metadata') {
      return Response.json({ latestGamedataVersion: 'live-v1', latestLocalizationBundleVersion: 'loc-v1' });
    }
    const { payload } = JSON.parse(init.body);
    if (url.pathname === '/localization') {
      assert.equal(payload.id, 'loc-v1:ENG_US');
      return localized ? Response.json({ 'Loc_ENG_US.txt': 'MAT_NAME|Slicing material\nPULSE_NAME|Pulse Modulator' })
        : new Response(null, { status: 502 });
    }
    assert.equal(url.pathname, '/data');
    assert.deepEqual(payload, { version: 'live-v1', includePveUnits: false, items: '100679712' });
    return Response.json(fixture);
  });
}

test('resolves the next tier price from the current-tier table key', async t => {
  const fetch = mockComlink(t, costs());
  const get = createModCostCatalog('http://localhost:3200');
  const [catalog, second] = await Promise.all([get(), get()]);
  assert.deepEqual(second, catalog);
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(catalog.version, 'live-v1');
  assert.equal(catalog.source, 'http://localhost:3200');
  assert.equal(catalog.stale, false);
  assert.equal(catalog.localized, true);
  assert.ok(Number.isFinite(Date.parse(catalog.fetchedAt)));
  assert.deepEqual(catalog.quotes.find(q => q.definitionId === '451' && q.fromTier === 1), {
    definitionId: '451', fromRarity: 5, fromTier: 1,
    toDefinitionId: '451', toRarity: 5, toTier: 2, kind: 'slice', requiredLevel: 15, minimumEquipGear: null,
    recipeId: 'first', credits: 18000, materials: [{ id: 'MAT', name: 'Slicing material', quantity: 10 }],
  });
  assert.equal(catalog.quotes.some(q => q.definitionId === '441'), false);
  assert.equal(catalog.quotes.some(q => q.definitionId === '461' && q.fromTier === 5), false);
});

test('quotes 5A promotion to 6E separately and preserves numeric costs when localization is unavailable', async t => {
  mockComlink(t, costs(), false);
  const catalog = await createModCostCatalog('http://localhost:3200')();
  assert.equal(catalog.localized, false);
  assert.deepEqual(catalog.quotes.find(q => q.kind === 'promote'), {
    definitionId: '451', fromRarity: 5, fromTier: 5,
    toDefinitionId: '461', toRarity: 6, toTier: 1, kind: 'promote', requiredLevel: 15, minimumEquipGear: 12,
    recipeId: 'promote', credits: 200000, materials: [{ id: 'MAT_PROMOTE', name: 'MAT_PROMOTE', quantity: 20 }],
  });
  assert.equal(catalog.quotes.find(q => q.definitionId === '461').minimumEquipGear, 12);
});

test('omits ambiguous, variable, unlinked, and unsupported costs instead of showing partial totals', async t => {
  const fixture = costs();
  fixture.table[0].row.push({ key: 'STATMOD_TIER_01', value: 'last' });
  fixture.recipe.find(recipe => recipe.id === 'last').ingredients.push({ id: 'OTHER_CURRENCY', type: 3, minQuantity: 1, maxQuantity: 1 });
  fixture.recipe.find(recipe => recipe.id === 'second').ingredients[0].minQuantity = 19;
  fixture.statMod.push({ id: '452', rarity: 5, slot: 3, setId: '4', promotionRecipeId: 'promote', promotionId: '461' });
  mockComlink(t, fixture);
  const catalog = await createModCostCatalog('http://localhost:3200')();
  assert.deepEqual(catalog.quotes.map(quote => [quote.definitionId, quote.recipeId]), [['451', 'promote']]);
});

test('rejects an empty or invalid recipe catalog', async t => {
  mockComlink(t, { ...costs(), recipe: [] });
  await assert.rejects(createModCostCatalog('http://localhost:3200')(), /Comlink returned/);
});
