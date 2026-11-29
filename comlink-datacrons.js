import { createVersionedCatalog } from './comlink-mod-definitions.js';
import { localizationMap } from './comlink-character-builds.js';

export function createDatacronCatalog(baseUrl) {
  return createVersionedCatalog(baseUrl, metadata => metadata?.latestGamedataVersion &&
    JSON.stringify([metadata.latestGamedataVersion, metadata.latestLocalizationBundleVersion]),
  async (request, _version, metadata) => {
    const version = metadata.latestGamedataVersion;
    const locale = metadata.latestLocalizationBundleVersion;
    const [data, strings] = await Promise.all([
      request('/data', { version, includePveUnits: false, items: '70368746274816' }),
      locale ? request('/localization', { id: `${locale}:ENG_US` }, { unzip: true }).catch(() => null) : null,
    ]);
    if (!Array.isArray(data.datacronSet) || !Array.isArray(data.ability)) throw new Error('Datacron definitions are unavailable.');
    const names = localizationMap(strings);
    const sets = data.datacronSet.flatMap(set => {
      const name = names.get(set.displayName);
      return name ? [{ id: set.id, name }] : [];
    });
    const abilityDescriptions = Object.fromEntries(data.ability.flatMap(ability => {
      const description = typeof ability.id === 'string' && ability.id.startsWith('datacron_') && names.get(ability.descKey);
      return description ? [[ability.id, description.replace(/\[(?:c|-|[\da-f]{6,8})\]/gi, '')]] : [];
    }));
    return { version, localized: names.size > 0, sets, abilityDescriptions };
  });
}
