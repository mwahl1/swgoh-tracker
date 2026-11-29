const MOD_DEFINITIONS = '33554432';
const REFRESH_INTERVAL = 60 * 60 * 1000;
const RETRY_INTERVAL = 60 * 1000;

export function createModCatalog(baseUrl) {
  return createVersionedCatalog(baseUrl, ({ latestGamedataVersion }) => latestGamedataVersion, async (request, version) => {
    const data = await request('/data', { version, includePveUnits: false, items: MOD_DEFINITIONS });
    if (!Array.isArray(data?.statMod) || !data.statMod.length ||
        !Array.isArray(data.statModSet) || !data.statModSet.length) {
      throw new Error('Comlink returned no mod definitions.');
    }
    const sets = data.statModSet.map(set => ({ id: set.id, requiredPieces: set.setCount, nameKey: set.name }));
    const setIds = new Set(sets.map(set => set.id));
    const definitions = data.statMod.map(mod => ({ id: mod.id, slot: mod.slot, setId: mod.setId, rarity: mod.rarity }));
    if (!sets.every(set => typeof set.id === 'string' && [2, 4].includes(set.requiredPieces)) ||
        !definitions.every(mod => typeof mod.id === 'string' && Number.isInteger(mod.slot) &&
          setIds.has(mod.setId) && Number.isInteger(mod.rarity))) {
      throw new Error('Comlink returned invalid mod definitions.');
    }
    return { version, definitions, sets };
  });
}

export function createVersionedCatalog(baseUrl, versionFromMetadata, loadCatalog) {
  let catalog;
  let previousVersion;
  let nextRefresh = 0;
  let refresh;
  let stale = false;

  async function request(path, payload, options = {}) {
    const response = await fetch(new URL(path, baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload, ...options }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Comlink metadata returned HTTP ${response.status}.`);
    return response.json();
  }

  async function update() {
    try {
      const metadata = await request('/metadata', {});
      const version = versionFromMetadata(metadata);
      if (typeof version !== 'string' || version === '') throw new Error('Comlink returned no game data version.');
      if (previousVersion !== version || catalog?.localized === false) {
        const data = await loadCatalog(request, version, metadata);
        catalog = { ...data, source: new URL(baseUrl).origin, fetchedAt: new Date().toISOString() };
        previousVersion = version;
      }
      nextRefresh = Date.now() + REFRESH_INTERVAL;
      stale = false;
    } catch (error) {
      nextRefresh = Date.now() + RETRY_INTERVAL;
      stale = true;
      if (!catalog) throw error;
    }
  }

  return async () => {
    if (refresh || Date.now() >= nextRefresh) {
      refresh ??= update().finally(() => { refresh = undefined; });
      await refresh;
    }
    if (!catalog) throw new Error('Comlink game data is temporarily unavailable.');
    return { ...catalog, stale };
  };
}
