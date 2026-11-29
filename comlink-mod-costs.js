import { localizationMap } from './comlink-character-builds.js';
import { createVersionedCatalog } from './comlink-mod-definitions.js';

// statMod definitions | tables | recipes | materials
const MOD_COST_DATA = '100679712';
const SLICING_RECIPE = 8;
const CURRENCY_ITEM = 3;
const MATERIAL_ITEM = 7;

function uniqueRecords(records) {
  const byId = new Map();
  for (const record of records) {
    if (typeof record?.id === 'string' && record.id) {
      byId.set(record.id, byId.has(record.id) ? null : record);
    }
  }
  return byId;
}

function recipePrice(recipe, materials, names) {
  if (recipe?.type !== SLICING_RECIPE || recipe.craftRequirement || recipe.viewRequirement ||
      recipe.requiredEraLevel || recipe.unlockLevel || !Array.isArray(recipe.ingredients)) return null;

  let credits = null;
  const items = new Map();
  for (const ingredient of recipe.ingredients) {
    const { type, id, minQuantity, maxQuantity } = ingredient ?? {};
    if (!Number.isSafeInteger(minQuantity) || minQuantity <= 0 || minQuantity !== maxQuantity) return null;
    if (type === CURRENCY_ITEM && id === 'GRIND' && credits === null) {
      credits = minQuantity;
      continue;
    }
    const material = materials.get(id);
    if (type !== MATERIAL_ITEM || !material || items.has(id)) return null;
    items.set(id, { id, name: names.get(material.nameKey) || id, quantity: minQuantity });
  }
  return credits !== null && items.size ? { credits, materials: [...items.values()] } : null;
}

function quote(mod, destination, fromTier, toTier, kind, recipe, prices) {
  const price = prices.get(recipe);
  if (!price) return null;
  return {
    definitionId: mod.id,
    fromRarity: mod.rarity,
    fromTier,
    toDefinitionId: destination.id,
    toRarity: destination.rarity,
    toTier,
    kind,
    requiredLevel: 15,
    minimumEquipGear: destination.rarity === 6 ? 12 : null,
    recipeId: recipe,
    ...price,
  };
}

function extractQuotes(data, names) {
  const definitions = uniqueRecords(data.statMod);
  const tables = uniqueRecords(data.table);
  const materials = uniqueRecords(data.material);
  const prices = new Map();
  for (const [id, recipe] of uniqueRecords(data.recipe)) {
    if (recipe?.type === SLICING_RECIPE) prices.set(id, recipePrice(recipe, materials, names));
  }
  const quotes = [];
  for (const mod of definitions.values()) {
    if (!mod || ![5, 6].includes(mod.rarity)) continue;
    const table = tables.get(mod.tierUpRecipeTableId);
    if (Array.isArray(table?.row)) {
      for (let tier = 1; tier < 5; tier++) {
        const rows = table.row.filter(row => row?.key === `STATMOD_TIER_0${tier}`);
        const entry = rows.length === 1 && quote(mod, mod, tier, tier + 1, 'slice', rows[0].value, prices);
        if (entry) quotes.push(entry);
      }
    }
    const promotion = definitions.get(mod.promotionId);
    if (mod.rarity === 5 && promotion?.rarity === 6 &&
        promotion.slot === mod.slot && promotion.setId === mod.setId) {
      const entry = quote(mod, promotion, 5, 1, 'promote', mod.promotionRecipeId, prices);
      if (entry) quotes.push(entry);
    }
  }
  return quotes;
}

export function createModCostCatalog(baseUrl) {
  return createVersionedCatalog(baseUrl, metadata => metadata?.latestGamedataVersion &&
    JSON.stringify([metadata.latestGamedataVersion, metadata.latestLocalizationBundleVersion]), async (request, _version, metadata) => {
    const version = metadata.latestGamedataVersion;
    const localizationVersion = metadata.latestLocalizationBundleVersion;
    const [data, localization] = await Promise.all([
      request('/data', { version, includePveUnits: false, items: MOD_COST_DATA }),
      localizationVersion ? request('/localization', { id: `${localizationVersion}:ENG_US` }, { unzip: true }).catch(() => null) : null,
    ]);
    const required = ['statMod', 'table', 'recipe', 'material'];
    if (!required.every(key => Array.isArray(data?.[key]) && data[key].length)) {
      throw new Error('Comlink returned incomplete mod cost definitions.');
    }
    const names = localizationMap(localization);
    const quotes = extractQuotes(data, names);
    if (!quotes.length) throw new Error('Comlink returned no supported mod cost quotes.');
    return { version, localized: names.size > 0, quotes };
  });
}
