const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const displayStats = [
  [1, 'Health', 'points'], [28, 'Protection', 'points'], [5, 'Speed', 'points'],
  [6, 'Physical damage', 'points'], [7, 'Special damage', 'points'],
  [8, 'Armor', '%'], [9, 'Resistance', '%'], [14, 'Physical critical chance', '%'],
  [15, 'Special critical chance', '%'], [16, 'Critical damage', '%'],
  [17, 'Potency', '%'], [18, 'Tenacity', '%'], [27, 'Health steal', '%'],
  [37, 'Physical accuracy', '%'], [38, 'Special accuracy', '%'],
  [39, 'Physical critical avoidance', '%'], [40, 'Special critical avoidance', '%'],
  [61, 'Mastery', 'points'],
];

function validBase(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || !loopbackHosts.has(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  return url;
}

function integerBetween(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function validRecordId(value) {
  return typeof value === 'string' && /^[0-9A-Za-z_]+$/.test(value);
}

function normalizeModStat(entry) {
  const stat = entry?.stat;
  const value = stat?.unscaledDecimalValue;
  if (!Number.isSafeInteger(stat?.unitStatId) || stat.unitStatId <= 0 ||
      (typeof value !== 'number' && typeof value !== 'string') || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value))) return null;
  // The engine reads the unscaled value directly. The display value can be rounded.
  return { stat: { unitStatId: stat.unitStatId, unscaledDecimalValue: String(value) } };
}

function normalizeMods(mods, level, gear) {
  if (!Array.isArray(mods) || mods.length > 6 || (mods.length && level < 50)) return null;
  const equippedSlots = new Set();
  const normalized = [];
  for (const mod of mods) {
    const modId = mod?.definitionId;
    if (typeof modId !== 'string' || !/^[1-8][1-6][1-6]$/.test(modId) ||
        equippedSlots.has(modId[2]) || (modId[1] === '6' && gear < 12) ||
        !integerBetween(mod.level, 1, 15) || !Array.isArray(mod.secondaryStat) || mod.secondaryStat.length > 4) return null;
    const primaryStat = normalizeModStat(mod.primaryStat);
    const secondaryStat = mod.secondaryStat.map(normalizeModStat);
    if (!primaryStat || secondaryStat.some(stat => !stat)) return null;
    equippedSlots.add(modId[2]);
    normalized.push({ definitionId: modId, level: mod.level, primaryStat, secondaryStat });
  }
  return normalized;
}

function prepareComparison(unit, proposedMods) {
  const { definitionId, currentLevel, currentRarity, currentTier, equipment, skill, relic } = unit ?? {};
  if (typeof definitionId !== 'string' || !/^[0-9A-Z_]+(?::[0-9A-Z_]+)?$/.test(definitionId) ||
      !integerBetween(currentLevel, 1, 85) || !integerBetween(currentRarity, 1, 7) ||
      !integerBetween(currentTier, 1, 13) || !Array.isArray(equipment) || equipment.length > 6 ||
      equipment.some(piece => !validRecordId(piece?.equipmentId) || !integerBetween(piece.slot, 0, 5)) ||
      !Array.isArray(skill) || skill.some(entry => !validRecordId(entry?.id) || !Number.isInteger(entry.tier)) ||
      (relic == null ? currentTier === 13 : !integerBetween(relic?.currentTier, 0, 12))) return null;
  const current = normalizeMods(unit.equippedStatMod, currentLevel, currentTier);
  const proposed = normalizeMods(proposedMods, currentLevel, currentTier);
  if (!current || !proposed) return null;
  const character = {
    definitionId, currentLevel, currentRarity, currentTier,
    equipment: equipment.map(({ equipmentId, slot }) => ({ equipmentId, slot })),
    skill: skill.map(({ id, tier }) => ({ id, tier })),
    relic: relic == null ? null : { currentTier: relic.currentTier },
  };
  return [
    { ...character, id: 'tracker-current-build', equippedStatMod: current },
    { ...character, id: 'tracker-proposed-build', equippedStatMod: proposed },
  ];
}

function displayValue(stats, id, unit) {
  const value = stats[id];
  if (!Number.isFinite(value)) return null;
  const display = unit === '%' ? value * 100 : value;
  return Number.isFinite(display) ? Number(display.toFixed(8)) : null;
}

function comparisonStats(response, submitted) {
  if (!Array.isArray(response) || response.length !== submitted.length ||
      response.some((unit, index) => unit?.definitionId !== submitted[index].definitionId ||
        unit?.id !== submitted[index].id || !unit?.stats?.final || typeof unit.stats.final !== 'object' ||
        Array.isArray(unit.stats.final))) return [];
  return displayStats.flatMap(([statId, name, unit]) => {
    const current = displayValue(response[0].stats.final, statId, unit);
    const proposed = displayValue(response[1].stats.final, statId, unit);
    if (current === null && proposed === null) return [];
    const delta = current === null || proposed === null ? null : Number((proposed - current).toFixed(8));
    return [{ statId, name, unit, current, proposed, delta }];
  });
}

export function createStatsProvider(baseUrl, { fetcher = fetch, timeoutMs = 5000 } = {}) {
  const url = validBase(baseUrl);
  const source = url ? { provider: 'SWGoH Stats', url: url.origin } : null;
  const endpoint = url && new URL('/api?flags=gameStyle,statIDs', url);
  if (endpoint?.hostname === 'localhost') endpoint.hostname = '127.0.0.1';
  const unavailable = (reason, message) => ({ available: false, source, stats: [], reason, message });

  return async function compareStats({ unit, proposedMods } = {}) {
    if (!baseUrl) return unavailable('disabled', 'The local SWGoH Stats service is not configured.');
    if (!endpoint) return unavailable('invalid-config', 'Configure SWGoH Stats with a local loopback URL.');
    const submitted = prepareComparison(unit, proposedMods);
    if (!submitted) return unavailable('incomplete-input', 'Exact current and proposed builds are required for a stat comparison.');
    const signal = AbortSignal.timeout(timeoutMs);
    const timeout = () => unavailable('timeout', 'The local SWGoH Stats service did not respond in time.');
    let response;
    try {
      response = await fetcher(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submitted), redirect: 'error', signal,
      });
    } catch {
      return signal.aborted ? timeout() : unavailable('unavailable', 'The local SWGoH Stats service is unavailable.');
    }
    if (!response.ok) return unavailable('unavailable', `The local SWGoH Stats service returned HTTP ${response.status}.`);
    try {
      const stats = comparisonStats(await response.json(), submitted);
      if (stats.some(stat => stat.delta !== null)) return { available: true, source, stats };
    } catch {
      if (signal.aborted) return timeout();
    }
    return unavailable('invalid-response', 'The local SWGoH Stats service did not return a comparable result for both builds.');
  };
}
