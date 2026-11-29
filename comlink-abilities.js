import { localizationMap } from './comlink-character-builds.js';
import { createVersionedCatalog } from './comlink-mod-definitions.js';
export { abilityProgress } from './ability-progress.js';

// skill | ability. The skill holds upgrade tiers, and its ability reference holds the display name.
const ABILITY_DATA = '2097156';
const omicronModes = [
  null, 'All modes', 'PvE', 'PvP', 'Guild Raids', 'Territory Battle combat missions',
  'Territory Battle special missions', 'Territory Battles', 'Territory Wars', 'Grand Arena',
  'Galactic War', 'Conquest', 'Galactic Challenges', 'PvE events', 'Grand Arena 3v3',
  'Grand Arena 5v5', 'Galactic Challenges 3v3', 'Galactic Challenges 5v5',
];

function specialUpgrades(skill) {
  const upgrades = [];
  for (const [index, tier] of skill.tier.entries()) {
    // A character ability starts at level 1. Tier index 0 is its first upgrade.
    const level = index + 2;
    if (tier.isZetaTier === true) upgrades.push({ level, kind: 'zeta' });
    if (tier.isOmicronTier === true) {
      const omicron = { level, kind: 'omicron' };
      if (Number.isInteger(skill.omicronMode) && skill.omicronMode >= 0) {
        omicron.modeId = skill.omicronMode;
        if (omicronModes[omicron.modeId]) omicron.mode = omicronModes[omicron.modeId];
      }
      upgrades.push(omicron);
    }
  }
  return upgrades;
}

export function createAbilityCatalog(baseUrl) {
  return createVersionedCatalog(baseUrl, metadata => metadata?.latestGamedataVersion &&
    JSON.stringify([metadata.latestGamedataVersion, metadata.latestLocalizationBundleVersion]), async (request, _version, metadata) => {
    const version = metadata.latestGamedataVersion;
    const localizationVersion = metadata.latestLocalizationBundleVersion;
    const [data, localization] = await Promise.all([
      request('/data', { version, includePveUnits: false, items: ABILITY_DATA }),
      localizationVersion ? request('/localization', { id: `${localizationVersion}:ENG_US` }, { unzip: true }).catch(() => null) : null,
    ]);
    if (!Array.isArray(data?.skill) || !data.skill.length || !Array.isArray(data.ability) || !data.ability.length ||
        !data.skill.every(skill => typeof skill?.id === 'string' && skill.id && Array.isArray(skill.tier) &&
          skill.tier.every(tier => tier && typeof tier === 'object' && !Array.isArray(tier))) ||
        new Set(data.skill.map(skill => skill.id)).size !== data.skill.length) {
      throw new Error('Comlink returned incomplete ability definitions.');
    }

    const names = localizationMap(localization);
    const nameKeys = new Map();
    for (const ability of data.ability) {
      if (typeof ability?.id === 'string' && typeof ability.nameKey === 'string') nameKeys.set(ability.id, ability.nameKey);
    }
    const abilities = data.skill.map(skill => ({
      id: skill.id,
      name: names.get(nameKeys.get(skill.abilityReference)) || skill.id,
      maxLevel: skill.tier.length + 1,
      upgrades: specialUpgrades(skill),
    }));
    return { version, localized: names.size > 0, abilities };
  });
}
