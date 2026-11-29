import { createVersionedCatalog } from './comlink-mod-definitions.js';

// units | modRecommendation | statMod and statModSet | recommendedSquad
const BUILD_DATA = (137438953472n | 134217728n | 33554432n | 2199023255552n).toString();

function localizationMap(response) {
  const source = response?.['Loc_ENG_US.txt'];
  if (typeof source !== 'string') return new Map();
  return new Map(source.split(/\r?\n/).filter(line => line.includes('|') && !line.startsWith('#')).map(line => {
    const separator = line.indexOf('|');
    return [line.slice(0, separator), line.slice(separator + 1).trim()];
  }));
}

export function createCharacterBuildCatalog(baseUrl) {
  return createVersionedCatalog(baseUrl, metadata => metadata?.latestGamedataVersion &&
    JSON.stringify([metadata.latestGamedataVersion, metadata.latestLocalizationBundleVersion]), async (request, _version, metadata) => {
    const version = metadata.latestGamedataVersion;
    const localizationVersion = metadata.latestLocalizationBundleVersion;
    const [data, localization] = await Promise.all([
      request('/data', { version, includePveUnits: false, items: BUILD_DATA }),
      localizationVersion ? request('/localization', { id: `${localizationVersion}:ENG_US` }, { unzip: true }).catch(() => null) : null,
    ]);
    if (!Array.isArray(data?.units) || !data.units.length ||
      !Array.isArray(data.modRecommendation) || !data.modRecommendation.length ||
      !Array.isArray(data.statModSet)) throw new Error('Comlink returned incomplete character builds.');

    const names = localizationMap(localization);
    const recommendations = new Map(data.modRecommendation.map(profile => [profile.id, profile]));
    const sets = data.statModSet.map(set => ({ id: set.id, label: names.get(set.name) || set.name, requiredPieces: set.setCount }));
    const characters = new Map();
    for (const unit of data.units) {
      if (unit.combatType !== 1 || typeof unit.baseId !== 'string' ||
          !unit.categoryId?.includes('any_obtainable')) continue;
      if (characters.get(unit.baseId)?.rarity >= unit.rarity) continue;
      const profiles = (unit.modRecommendation ?? []).flatMap(ref => {
        const recommendation = recommendations.get(ref.recommendationSetId);
        if (!recommendation) return [];
        return [{
          minimumGearTier: ref.unitTier,
          sets: recommendation.setRecommendation,
          primaries: recommendation.primaryStatRecommendation,
          secondaries: recommendation.secondaryStatRecommendation,
          tip: names.get(recommendation.tipKey) || null,
        }];
      }).sort((a, b) => a.minimumGearTier - b.minimumGearTier);
      characters.set(unit.baseId, {
        id: unit.baseId, name: names.get(unit.nameKey) || unit.baseId, rarity: unit.rarity,
        role: unit.categoryId.find(category => category.startsWith('role_'))?.slice(5) ?? null,
        profiles,
      });
    }
    if (!characters.size) throw new Error('Comlink returned no obtainable characters.');
    const suggestedSquads = (Array.isArray(data.recommendedSquad) ? data.recommendedSquad : []).flatMap(squad => {
      if (typeof squad.id !== 'string' || !Array.isArray(squad.unitDefId) ||
          !squad.unitDefId.length || squad.unitDefId.length > 5 ||
          !squad.unitDefId.every(id => typeof id === 'string' && characters.has(id.split(':')[0]))) return [];
      return [{
        id: squad.id,
        name: names.get(squad.name) || squad.id.replace(/^RecommendedSquads_/, '').replaceAll('_', ' '),
        units: squad.unitDefId,
      }];
    });
    return { version, localized: names.size > 0, characters: [...characters.values()], sets, suggestedSquads };
  });
}
