import { characterPortrait } from './unit-visuals.js';

const modSlots = new Map([[2, 'Square'], [3, 'Arrow'], [4, 'Diamond'], [5, 'Triangle'], [6, 'Circle'], [7, 'Cross']]);

function numberOrNull(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function auditUnit(mods, modDefinitions, setSizes) {
  const result = { openSlots: null, missingSlots: [], underLevel: null, unpaired: null, speed: null };
  if (!Array.isArray(mods)) return result;

  const definitions = mods.map(mod => modDefinitions.get(mod.definitionId));
  const slots = new Set(definitions.map(definition => definition?.slot));
  if (definitions.every(definition => modSlots.has(definition?.slot)) && slots.size === mods.length) {
    result.missingSlots = [...modSlots].filter(([id]) => !slots.has(id)).map(([, name]) => name);
    result.openSlots = result.missingSlots.length;
  }

  if (mods.every(mod => numberOrNull(mod.level) != null)) result.underLevel = mods.filter(mod => mod.level < 15).length;

  if (result.openSlots != null && definitions.every(definition => [2, 4].includes(setSizes.get(definition.setId)))) {
    const counts = new Map();
    for (const { setId } of definitions) counts.set(setId, (counts.get(setId) ?? 0) + 1);
    result.unpaired = [...counts].reduce((total, [setId, count]) => total + count % setSizes.get(setId), 0);
  }

  if (mods.every(mod => Array.isArray(mod.secondaries) && mod.secondaries.every(stat => {
    const id = numberOrNull(stat?.statId);
    return id != null && (id !== 5 || numberOrNull(stat.value) != null);
  }))) {
    result.speed = mods.reduce((total, mod) => total + mod.secondaries
      .filter(stat => Number(stat.statId) === 5)
      .reduce((sum, stat) => sum + Number(stat.value) / 10000, 0), 0);
  }
  return result;
}

function setupAudit() {
  const element = id => document.getElementById(id);
  const input = element('ally-code');
  const form = element('lookup');
  const submit = form.querySelector('button');
  const status = element('status');
  const character = element('character');
  const check = element('check');
  const threshold = element('speed-threshold');
  const storageKey = 'swgoh-tracker:ally-code';
  const isCode = value => /^[1-9]{9}$/.test(value ?? '');
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const display = value => value == null ? 'Unavailable' : number.format(value);
  let rows = [];
  let allyCode = '';

  async function read(path) {
    const response = await fetch(path, { signal: AbortSignal.timeout(20000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed to load ' + path);
    return data;
  }

  function renderRow(entry) {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    const build = document.createElement('a');
    build.href = '/builds?' + new URLSearchParams({ allyCode, unit: entry.id });
    build.className = 'unit-label';
    build.append(characterPortrait(entry), entry.name);
    heading.append(build);
    row.append(heading);

    for (const value of [entry.gear, entry.openSlots, entry.underLevel, entry.unpaired, entry.speed]) {
      row.insertCell().textContent = display(value);
    }
    const help = row.insertCell();
    help.className = 'audit-help';
    help.textContent = entry.openSlots > 0 ? 'Check these slots · ' + entry.missingSlots.join(', ')
      : entry.underLevel > 0 ? 'Review which equipped mods are worth leveling.'
      : entry.unpaired > 0 ? 'Check whether off-set pieces serve the build.'
      : entry.lowSpeed ? 'Check whether this character needs more speed for its role.'
      : entry.unknown ? 'Some mod details are unavailable.'
      : 'No active checks flagged this character.';
    return row;
  }

  function render() {
    const query = character.value.trim().toLowerCase();
    const speedTarget = threshold.validity.valid ? threshold.valueAsNumber : 0;
    const active = check.value;
    const visible = rows.map(entry => {
      const lowSpeed = speedTarget > 0 && entry.speed != null && entry.speed < speedTarget;
      const unknown = [entry.openSlots, entry.underLevel, entry.unpaired, entry.speed].some(value => value == null);
      return { ...entry, lowSpeed, unknown };
    }).filter(entry => {
      if (![entry.name, entry.id].some(value => value.toLowerCase().includes(query))) return false;
      if (active === 'all') return true;
      if (active === 'any') return entry.openSlots > 0 || entry.underLevel > 0 || entry.unpaired > 0 || entry.lowSpeed;
      return entry[active] > 0;
    }).sort((a, b) =>
      (b.openSlots ?? 0) - (a.openSlots ?? 0) ||
      (b.underLevel ?? 0) - (a.underLevel ?? 0) ||
      (b.unpaired ?? 0) - (a.unpaired ?? 0) ||
      Number(b.lowSpeed) - Number(a.lowSpeed) ||
      (b.gear ?? 0) - (a.gear ?? 0) || a.name.localeCompare(b.name));

    element('matches').textContent = active === 'lowSpeed' && !(speedTarget > 0)
      ? 'Enter a positive secondary speed target to enable this check.'
      : display(visible.length) + ' of ' + display(rows.length) + ' checked characters match.';
    element('audit-rows').replaceChildren(...visible.map(renderRow));
  }

  character.addEventListener('input', render);
  check.addEventListener('change', render);
  threshold.addEventListener('input', render);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const requested = input.value.replace(/[\s-]/g, '');
    if (!isCode(requested)) {
      status.textContent = 'Enter nine digits from 1 to 9.';
      input.focus();
      return;
    }
    status.textContent = 'Loading roster and mod definitions from Comlink…';
    submit.disabled = true;
    element('audit').hidden = true;
    try {
      const [player, builds, catalog] = await Promise.all([
        read('/api/player?allyCode=' + requested),
        read('/api/character-builds'),
        read('/api/mod-definitions').catch(() => null),
      ]);
      if (!Array.isArray(player.roster)) throw new Error('Comlink did not return a roster for this player.');
      if (!Array.isArray(builds.characters)) throw new Error('Character metadata is unavailable.');
      const useModCatalog = Boolean(catalog && catalog.version === builds.version && !catalog.stale && !builds.stale);
      const byCharacter = new Map(builds.characters.map(entry => [entry.id, entry]));
      const byDefinition = new Map((useModCatalog ? catalog.definitions : []).map(entry => [entry.id, entry]));
      const setSizes = new Map((useModCatalog ? catalog.sets : []).map(entry => [entry.id, entry.requiredPieces]));
      rows = player.roster.flatMap(unit => {
        const id = unit.id?.split(':')[0];
        const metadata = byCharacter.get(id);
        if (!metadata || !(unit.level >= 50)) return [];
        return [{ id, name: metadata.name || id, thumbnail: metadata.thumbnail, gear: unit.gear,
          ...auditUnit(unit.equippedMods, byDefinition, setSizes) }];
      });
      allyCode = requested;
      input.value = allyCode;
      try { localStorage.setItem(storageKey, allyCode); } catch { /* Storage is optional. */ }
      const url = new URL(location.href);
      url.searchParams.set('allyCode', allyCode);
      history.replaceState(null, '', url);
      for (const [id, path] of [['back', '/'], ['mod-report', '/mod-report'], ['optimizer', '/optimizer'], ['loadouts', '/loadouts']]) {
        element(id).href = path + '?allyCode=' + allyCode;
      }
      const unavailable = rows.filter(entry => [entry.openSlots, entry.underLevel, entry.unpaired, entry.speed].some(value => value == null)).length;
      element('player').textContent = (player.name || allyCode) + ' · ' + allyCode;
      element('checked').textContent = display(rows.length);
      element('open').textContent = display(rows.some(entry => entry.openSlots != null) ? rows.filter(entry => entry.openSlots > 0).length : null);
      element('under').textContent = display(rows.some(entry => entry.underLevel != null) ? rows.reduce((count, entry) => count + (entry.underLevel ?? 0), 0) : null);
      element('sets').textContent = display(rows.some(entry => entry.unpaired != null) ? rows.filter(entry => entry.unpaired > 0).length : null);
      element('coverage').textContent = [
        'Equipped mods only. ' + display(unavailable) + ' checked characters have at least one unavailable check.',
        useModCatalog ? '' : 'Matching current mod definitions are unavailable. Slot and set checks require matching definitions.',
        builds.stale ? 'Character eligibility uses the last available character catalog.' : '',
      ].filter(Boolean).join(' ');
      status.textContent = 'Loaded from Comlink at ' + (player.source || 'the configured service') + ' · ' + new Date(player.fetchedAt || Date.now()).toLocaleString();
      element('audit').hidden = false;
      render();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  const code = new URLSearchParams(location.search).get('allyCode');
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch { /* Storage is optional. */ }
  if (isCode(code)) input.value = code;
  else if (isCode(saved)) input.value = saved;
  form.requestSubmit();
}

if (typeof document !== 'undefined') setupAudit();
