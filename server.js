import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createModCatalog } from './comlink-mod-definitions.js';
import { createCharacterBuildCatalog } from './comlink-character-builds.js';
import { createStatsProvider } from './stats-provider.js';
import { createAbilityCatalog } from './comlink-abilities.js';
import { createDatacronCatalog } from './comlink-datacrons.js';
import { createModCostCatalog } from './comlink-mod-costs.js';

const comlink = process.env.COMLINK_URL || 'http://localhost:3200';
const getModCatalog = createModCatalog(comlink);
const getCharacterBuilds = createCharacterBuildCatalog(comlink);
const compareStats = createStatsProvider(process.env.STATS_URL || 'http://localhost:3223');
const getAbilityCatalog = createAbilityCatalog(comlink);
const getDatacronCatalog = createDatacronCatalog(comlink);
const getModCostCatalog = createModCostCatalog(comlink);
const port = Number(process.env.PORT || 3300);
const assets = {
  '/': ['index.html', 'text/html'],
  '/dashboard.js': ['dashboard.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/unit-visuals.js': ['unit-visuals.js', 'text/javascript'],
  '/abilities-view.js': ['abilities-view.js', 'text/javascript'],
  '/ability-progress.js': ['ability-progress.js', 'text/javascript'],
  '/raids': ['raids.html', 'text/html'],
  '/raids.js': ['raids.js', 'text/javascript'],
  '/raid-planner.js': ['raid-planner.js', 'text/javascript'],
  '/legacy-raids.js': ['legacy-raids.js', 'text/javascript'],
  '/raid-upgrades.js': ['raid-upgrades.js', 'text/javascript'],
  '/raid-history.js': ['raid-history.js', 'text/javascript'],
  '/evidence-data.js': ['evidence-data.js', 'text/javascript'],
  '/evidence-objective.js': ['evidence-objective.js', 'text/javascript'],
  '/evidence': ['evidence.html', 'text/html'],
  '/evidence.js': ['evidence.js', 'text/javascript'],
  '/plans': ['plans.html', 'text/html'],
  '/plans.js': ['plans.js', 'text/javascript'],
  '/move-runner': ['runner.html', 'text/html'],
  '/runner.js': ['runner.js', 'text/javascript'],
  '/progression': ['progression.html', 'text/html'],
  '/progression.js': ['progression.js', 'text/javascript'],
  '/progression-data.js': ['progression-data.js', 'text/javascript'],
  '/fleet': ['fleet.html', 'text/html'],
  '/fleet.js': ['fleet.js', 'text/javascript'],
  '/datacrons': ['datacrons.html', 'text/html'],
  '/datacrons.js': ['datacrons.js', 'text/javascript'],
  '/grand-arena': ['grand-arena.html', 'text/html'],
  '/grand-arena.js': ['grand-arena.js', 'text/javascript'],
  '/mod-report': ['mod-report.html', 'text/html'],
  '/mod-report.js': ['mod-report.js', 'text/javascript'],
  '/loadouts': ['loadouts.html', 'text/html'],
  '/loadouts.js': ['loadouts.js', 'text/javascript'],
  '/loadouts.css': ['loadouts.css', 'text/css'],
  '/teams': ['teams.html', 'text/html'],
  '/teams.js': ['teams.js', 'text/javascript'],
  '/gac-lineups.js': ['gac-lineups.js', 'text/javascript'],
  '/builds': ['builds.html', 'text/html'],
  '/builds.js': ['builds.js', 'text/javascript'],
  '/optimizer': ['optimizer.html', 'text/html'],
  '/optimizer.js': ['optimizer.js', 'text/javascript'],
  '/optimize.js': ['optimize.js', 'text/javascript'],
  '/audit': ['audit.html', 'text/html'],
  '/audit.js': ['audit.js', 'text/javascript'],
  '/upgrades': ['upgrades.html', 'text/html'],
  '/upgrades.js': ['upgrades.js', 'text/javascript'],
  '/speed-tuning': ['speed-tuning.html', 'text/html'],
  '/speed-tuning.js': ['speed-tuning.js', 'text/javascript'],
  '/remod': ['remod.html', 'text/html'],
  '/remod.js': ['remod.js', 'text/javascript'],
  '/move-checklist.js': ['move-checklist.js', 'text/javascript'],
  '/inventory': ['inventory.html', 'text/html'],
  '/inventory.js': ['inventory.js', 'text/javascript'],
  '/inventory-data.js': ['inventory-data.js', 'text/javascript'],
};

function modStat(entry) {
  if (!entry?.stat) return null;
  return { statId: entry.stat.unitStatId, value: entry.stat.statValueDecimal, rolls: entry.statRolls };
}

function galacticPower(profileStats) {
  const entries = Array.isArray(profileStats) ? profileStats : [];
  const byName = new Map(entries.map(entry => [entry.nameKey, entry.value]));
  const read = key => {
    const value = byName.get(key);
    return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
  };
  return {
    total: read('STAT_GALACTIC_POWER_ACQUIRED_NAME'),
    characters: read('STAT_CHARACTER_GALACTIC_POWER_ACQUIRED_NAME'),
    ships: read('STAT_SHIP_GALACTIC_POWER_ACQUIRED_NAME'),
  };
}

function grandArena(player) {
  const { playerSkillRating, playerRankStatus } = player.playerRating ?? {};
  const seasons = (Array.isArray(player.seasonStatus) ? player.seasonStatus : []).flatMap(season => {
    const id = season.seasonId;
    if (typeof id !== 'string' || !id) return [];
    const format = id.match(/(?:^|_)(3v3|5v5)(?:_|$)/)?.[1] ?? null;
    return [{ id, format, league: season.league ?? null, divisionId: season.division ?? null, points: season.seasonPoints ?? null }];
  });
  return {
    rating: playerSkillRating?.skillRating ?? null,
    league: playerRankStatus?.leagueId ?? null,
    divisionId: playerRankStatus?.divisionId ?? null,
    seasons,
  };
}

function reply(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function lookupPlayer(allyCode) {
  const upstream = await fetch(new URL('/player', comlink), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: { allyCode } }),
    signal: AbortSignal.timeout(15000),
  });
  if (upstream.status === 404) return { status: 404, error: 'Comlink could not find this player.' };
  if (!upstream.ok) return { status: 502, error: `Comlink returned HTTP ${upstream.status}.` };
  const player = await upstream.json();
  if (String(player?.allyCode) !== allyCode) return { status: 502, error: 'Comlink did not return a matching player.' };
  return { player };
}

async function readPreview(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 8192) {
      request.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); } catch { return null; }
}

const modId = /^[A-Za-z0-9_-]{1,128}$/;
function validModIds(ids, min) {
  return Array.isArray(ids) && ids.length >= min && ids.length <= 6 && new Set(ids).size === ids.length &&
    ids.every(id => typeof id === 'string' && modId.test(id));
}

async function statPreview(request, response) {
  const input = await readPreview(request).catch(() => null);
  const invalid = (status, reason, message) => reply(response, status, { available: false, reason, message, stats: [] });
  if (typeof input?.allyCode !== 'string' || !/^[1-9]{9}$/.test(input.allyCode) ||
    typeof input.unitId !== 'string' || !/^[A-Z0-9_:-]{1,128}$/.test(input.unitId) ||
    !validModIds(input.proposedModIds, 6) || !validModIds(input.currentModIds, 0)) {
    return invalid(400, 'invalid-plan', 'Choose a character and a six-slot proposal from the tracker.');
  }
  try {
    const [lookup, catalog] = await Promise.all([lookupPlayer(input.allyCode), getModCatalog()]);
    if (!lookup.player) return invalid(lookup.status, 'player-unavailable', lookup.error);
    const roster = Array.isArray(lookup.player.rosterUnit) ? lookup.player.rosterUnit : [];
    const unit = roster.find(entry => entry.definitionId === input.unitId);
    if (!unit || !Array.isArray(unit.equippedStatMod)) {
      return invalid(409, 'snapshot-changed', 'The latest Comlink snapshot has no equipment for this character. Reload the optimizer.');
    }
    const current = new Set(unit.equippedStatMod.map(mod => mod.id));
    if (current.size !== input.currentModIds.length || !input.currentModIds.every(id => current.has(id))) {
      return invalid(409, 'snapshot-changed', 'This character’s equipped mods have changed. Reload the optimizer.');
    }
    const mods = new Map(roster.flatMap(owner => owner.equippedStatMod ?? []).map(mod => [mod.id, mod]));
    const proposedMods = input.proposedModIds.map(id => mods.get(id));
    if (proposedMods.some(mod => !mod)) {
      return invalid(409, 'mod-not-in-live-roster', 'Stat previews need mods from the current Comlink roster. An imported or moved mod is unavailable.');
    }
    const definitions = new Map(catalog.definitions.map(definition => [definition.id, definition]));
    const proposedDefinitions = proposedMods.map(mod => definitions.get(mod.definitionId));
    const slots = new Set(proposedDefinitions.map(definition => definition?.slot));
    if (slots.size !== 6 || [...slots].some(slot => !Number.isInteger(slot) || slot < 2 || slot > 7) ||
        (!(unit.currentTier >= 12) && proposedDefinitions.some(definition => definition.rarity >= 6))) {
      return invalid(400, 'invalid-loadout', 'The proposal must fill six different eligible slots.');
    }
    const result = await compareStats({ unit, proposedMods });
    return reply(response, 200, result);
  } catch (error) {
    console.error('Stat preview failed:', error.message);
    return invalid(502, 'preview-unavailable', 'The latest Comlink snapshot or local stat calculator is unavailable.');
  }
}

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/api/stat-preview' && request.method === 'POST') return statPreview(request, response);
  if (request.method !== 'GET') return reply(response, 405, { error: 'Method not allowed.' });

  if (url.pathname === '/api/datacrons') {
    const allyCode = url.searchParams.get('allyCode') || '';
    if (!/^[1-9]{9}$/.test(allyCode)) return reply(response, 400, { error: 'Enter nine digits from 1 to 9.' });
    try {
      const [{ player, status, error }, catalog] = await Promise.all([
        lookupPlayer(allyCode), getDatacronCatalog().catch(() => null),
      ]);
      if (!player) return reply(response, status, { error });
      if (!Array.isArray(player.datacron)) return reply(response, 502, { error: 'Datacron inventory is unavailable in this snapshot.' });
      const affixes = new Set(player.datacron.flatMap(datacron => (datacron.affix ?? []).map(affix => affix.abilityId)));
      const setIds = new Set(player.datacron.map(datacron => datacron.setId));
      return reply(response, 200, {
        allyCode, name: player.name, source: new URL(comlink).origin, fetchedAt: new Date().toISOString(), datacrons: player.datacron,
        sets: catalog?.sets.filter(set => setIds.has(set.id)),
        abilityDescriptions: catalog ? Object.fromEntries([...affixes].flatMap(id =>
          Object.hasOwn(catalog.abilityDescriptions, id) ? [[id, catalog.abilityDescriptions[id]]] : [])) : undefined,
      });
    } catch {
      return reply(response, 502, { error: 'Could not load datacrons from Comlink. Try again shortly.' });
    }
  }

  if (url.pathname === '/api/abilities') {
    try {
      return reply(response, 200, await getAbilityCatalog());
    } catch {
      return reply(response, 502, { error: 'Ability definitions are unavailable from Comlink. Try again shortly.' });
    }
  }

  if (url.pathname === '/api/mod-costs') {
    try {
      return reply(response, 200, await getModCostCatalog());
    } catch {
      return reply(response, 502, { error: 'Mod slicing costs are unavailable from Comlink. Try again shortly.' });
    }
  }

  if (url.pathname === '/api/mod-definitions') {
    try {
      return reply(response, 200, await getModCatalog());
    } catch (error) {
      console.error('Comlink mod definitions lookup failed:', error.message);
      return reply(response, 502, { error: 'Mod definitions are unavailable from Comlink. Try again shortly.' });
    }
  }

  if (url.pathname === '/api/character-builds') {
    try {
      return reply(response, 200, await getCharacterBuilds());
    } catch (error) {
      console.error('Comlink character builds lookup failed:', error.message);
      return reply(response, 502, { error: 'Character builds are unavailable from Comlink. Try again shortly.' });
    }
  }

  if (url.pathname === '/api/player') {
    const allyCode = url.searchParams.get('allyCode') || '';
    if (!/^[1-9]{9}$/.test(allyCode)) return reply(response, 400, { error: 'Enter nine digits from 1 to 9.' });
    try {
      const { player, status, error } = await lookupPlayer(allyCode);
      if (!player) return reply(response, status, { error });
      const roster = Array.isArray(player.rosterUnit) ? player.rosterUnit.map(unit => ({
        id: unit.definitionId,
        level: unit.currentLevel,
        stars: unit.currentRarity,
        gear: unit.currentTier,
        relic: unit.relic?.currentTier,
        skills: Array.isArray(unit.skill) ? unit.skill.map(skill => ({ id: skill.id, tier: skill.tier })) : null,
        mods: Array.isArray(unit.equippedStatMod) ? unit.equippedStatMod.length : null,
        equippedMods: Array.isArray(unit.equippedStatMod) ? unit.equippedStatMod.map(mod => ({
          id: mod.id,
          definitionId: mod.definitionId,
          level: mod.level,
          tier: mod.tier,
          levelCost: mod.levelCost ? { currency: mod.levelCost.currency, quantity: mod.levelCost.quantity } : null,
          primary: modStat(mod.primaryStat),
          secondaries: Array.isArray(mod.secondaryStat) ? mod.secondaryStat.map(modStat) : null,
        })) : null,
      })) : null;
      const mods = roster?.every(unit => unit.mods !== null)
        ? roster.reduce((total, unit) => total + unit.mods, 0)
        : null;
      return reply(response, 200, {
        name: player.name, guild: player.guildName, level: player.level,
        allyCode, roster, mods, source: new URL(comlink).origin,
        schemaVersion: 1,
        inventoryScope: 'equipped-only',
        fetchedAt: new Date().toISOString(),
        datacrons: Array.isArray(player.datacron) ? player.datacron.length : null,
        power: galacticPower(player.profileStat),
        grandArena: grandArena(player),
      });
    } catch (error) {
      console.error('Comlink lookup failed:', error.message);
      return reply(response, 502, { error: 'Could not load the player from Comlink. Check the service and retry.' });
    }
  }

  if (!Object.hasOwn(assets, url.pathname)) return reply(response, 404, { error: 'Page not found.' });
  const [file, type] = assets[url.pathname];
  try {
    const content = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
    response.end(content);
  } catch {
    reply(response, 500, { error: 'Could not load the dashboard asset.' });
  }
}).listen(port, '127.0.0.1', () => console.log(`SWGOH Tracker: http://127.0.0.1:${port}`));
