import { characterPortrait, modSlotBadge } from './unit-visuals.js';

const stats = new Map([
  [1, ['Health', 'defense']], [5, ['Speed', 'speed']], [16, ['Critical damage', 'offense']],
  [17, ['Potency', 'utility']], [18, ['Tenacity', 'utility']], [28, ['Protection', 'defense']],
  [41, ['Offense', 'offense']], [42, ['Defense', 'defense']], [48, ['Offense %', 'offense']],
  [49, ['Defense %', 'defense']], [52, ['Accuracy', 'offense']], [53, ['Critical chance', 'offense']],
  [54, ['Critical avoidance', 'defense']], [55, ['Health %', 'defense']], [56, ['Protection %', 'defense']],
]);
const slotNames = new Map([[2, 'Square'], [3, 'Arrow'], [4, 'Diamond'], [5, 'Triangle'], [6, 'Circle'], [7, 'Cross']]);
const setNames = new Map([
  ['1', 'Health'], ['2', 'Offense'], ['3', 'Defense'], ['4', 'Speed'],
  ['5', 'Critical chance'], ['6', 'Critical damage'], ['7', 'Potency'], ['8', 'Tenacity'],
]);

function numeric(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function reportMods(roster) {
  const observations = new Map();
  const mods = roster.flatMap(unit => (unit.equippedMods ?? []).map(mod => ({ ...mod, owner: unit.name ?? unit.id, ownerId: unit.id })));
  for (const { secondaries } of mods) {
    for (const stat of secondaries ?? []) {
      const statId = numeric(stat?.statId);
      const value = numeric(stat?.value);
      if (!stats.has(statId) || value == null) continue;
      if (!observations.has(statId)) observations.set(statId, []);
      observations.get(statId).push(value);
    }
  }

  const percentiles = new Map();
  for (const [statId, values] of observations) {
    values.sort((a, b) => a - b);
    const ranks = new Map();
    for (let first = 0; first < values.length;) {
      let end = first + 1;
      while (values[end] === values[first]) end++;
      ranks.set(values[first], 100 * (first + end) / (2 * values.length));
      first = end;
    }
    percentiles.set(statId, ranks);
  }

  return mods.map(mod => {
    const scores = { overall: null, offense: null, defense: null };
    let speed = null;
    let speedPerRoll = null;
    const breakdown = mod.secondaries?.map(stat => {
      const statId = numeric(stat?.statId);
      const value = numeric(stat?.value);
      const points = percentiles.get(statId)?.get(value) ?? null;
      if (points != null) {
        const group = stats.get(statId)[1];
        if (group === 'offense' || group === 'defense') scores[group] = (scores[group] ?? 0) + points;
        scores.overall = (scores.overall ?? 0) + points;
      }
      if (statId === 5 && value != null) {
        speed = value / 10000;
        const rolls = numeric(stat.rolls);
        if (rolls > 0) speedPerRoll = speed / rolls;
      }
      return { stat, points, count: observations.get(statId)?.length };
    }) ?? null;
    return { ...mod, breakdown, ...scores, speed, speedPerRoll };
  });
}

function setupReport() {
  const element = id => document.getElementById(id);
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const display = value => value == null ? '—' : number.format(value);
  const playerCode = value => /^[1-9]{9}$/.test(value ?? '');
  const storageKey = 'swgoh-tracker:ally-code';
  const input = element('ally-code');
  const form = element('lookup');
  const submit = form.querySelector('button');
  const status = element('status');
  const owner = element('owner');
  const sort = element('sort');
  const level = element('level');
  const slot = element('slot');
  const set = element('set');
  const catalogStatus = element('catalog-status');
  const previous = element('previous');
  const next = element('next');
  const pageSize = 50;
  let mods = [];
  let characters = new Map();
  let page = 0;

  function statLabel(stat) {
    const statId = numeric(stat?.statId);
    const value = numeric(stat?.value);
    if (statId == null || value == null) return 'Unavailable';
    const name = stats.get(statId)?.[0] ?? 'Stat ' + statId;
    if (statId === 5) return name + ' +' + display(value / 10000);
    return name + ' · raw ' + display(value);
  }

  function renderRow(mod) {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    const owner = document.createElement('span');
    owner.className = 'unit-label';
    const metadata = characters.get(mod.ownerId?.split(':')[0]);
    owner.append(characterPortrait({ name: mod.owner, thumbnail: metadata?.thumbnail }), mod.owner ?? 'Unavailable');
    heading.append(owner);
    row.append(heading);
    const identity = row.insertCell();
    if (mod.catalog) {
      identity.append(modSlotBadge(mod.catalog.slot), ' · ', setNames.get(mod.catalog.setId) ?? 'Set ' + mod.catalog.setId);
    } else {
      identity.textContent = mod.definitionId ?? '—';
    }
    for (const value of [display(mod.level), display(mod.speed), display(mod.offense), display(mod.defense), display(mod.overall)]) {
      row.insertCell().textContent = value;
    }

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'View stats';
    const list = document.createElement('ul');
    list.className = 'stat-list';
    const lines = ['Primary · ' + statLabel(mod.primary), 'Definition ID ' + (mod.definitionId ?? '—'), 'Tier ID ' + display(mod.tier)];
    if (mod.catalog) lines.push(display(mod.catalog.rarity) + '-dot rarity');
    if (mod.speedPerRoll != null) lines.push('Speed per reported roll · ' + display(mod.speedPerRoll));
    if (!mod.breakdown?.length) lines.push(mod.breakdown ? 'No reported secondaries' : 'Secondaries unavailable');
    for (const { stat, points, count } of mod.breakdown ?? []) {
      let line = statLabel(stat);
      if (stat?.rolls != null) line += ' · ' + display(stat.rolls) + ' rolls';
      if (points != null) line += ' · ' + display(points) + ' points (' + display(count) + ' observations)';
      lines.push(line);
    }
    for (const line of lines) {
      const item = document.createElement('li');
      item.textContent = line;
      list.append(item);
    }
    details.append(summary, list);
    row.insertCell().append(details);
    return row;
  }

  function render() {
    const query = owner.value.trim().toLowerCase();
    const filter = level.value;
    const column = sort.value;
    const matching = mods.filter(mod => {
      const matchesQuery = [mod.owner, mod.ownerId, mod.definitionId].some(value => String(value ?? '').toLowerCase().includes(query));
      const modLevel = numeric(mod.level);
      const matchesLevel = !filter || (modLevel != null && (filter === 'max' ? modLevel === 15 : modLevel < 15));
      const matchesSlot = !slot.value || String(mod.catalog?.slot) === slot.value;
      const matchesSet = !set.value || mod.catalog?.setId === set.value;
      return matchesQuery && matchesLevel && matchesSlot && matchesSet;
    });
    matching.sort((a, b) => (b[column] ?? -1) - (a[column] ?? -1));
    const start = page * pageSize;
    const visible = matching.slice(start, start + pageSize);
    previous.disabled = start === 0;
    next.disabled = start + pageSize >= matching.length;
    element('matches').textContent = visible.length
      ? display(start + 1) + '–' + display(start + visible.length) + ' of ' + display(matching.length) + ' matching mods'
      : 'No equipped mods match the current filters.';
    element('rows').replaceChildren(...visible.map(renderRow));
  }

  function resetPage() {
    page = 0;
    render();
  }

  owner.addEventListener('input', resetPage);
  sort.addEventListener('change', resetPage);
  level.addEventListener('change', resetPage);
  slot.addEventListener('change', resetPage);
  set.addEventListener('change', resetPage);
  previous.addEventListener('click', () => { page--; render(); });
  next.addEventListener('click', () => { page++; render(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const allyCode = input.value.replace(/[\s-]/g, '');
    if (!playerCode(allyCode)) {
      status.textContent = 'Enter nine digits from 1 to 9.';
      input.focus();
      return;
    }

    status.textContent = 'Loading equipped mods from Comlink…';
    submit.disabled = true;
    element('report').hidden = true;
    try {
      const catalogRequest = fetch('/api/mod-definitions', { signal: AbortSignal.timeout(12000) })
        .then(response => response.ok ? response.json() : null)
        .catch(() => null);
      const characterRequest = fetch('/api/character-builds', { signal: AbortSignal.timeout(18000) })
        .then(response => response.ok ? response.json() : null)
        .catch(() => null);
      const response = await fetch('/api/player?allyCode=' + allyCode);
      const player = await response.json();
      if (!response.ok) throw new Error(player.error || 'Could not load the player.');
      if (!Array.isArray(player.roster)) throw new Error('Comlink did not return a roster for this player.');
      const availableUnits = player.roster.filter(unit => Array.isArray(unit.equippedMods));
      if (!availableUnits.length && player.roster.length) throw new Error('Comlink did not return equipped mod details for this roster.');
      const [catalog, builds] = await Promise.all([catalogRequest, characterRequest]);
      const definitions = new Map((catalog?.definitions ?? []).map(definition => [definition.id, definition]));
      characters = new Map((builds?.characters ?? []).map(unit => [unit.id, unit]));
      const namedUnits = availableUnits.map(unit => ({
        ...unit, name: characters.get(unit.id?.split(':')[0])?.name ?? unit.name,
      }));
      mods = reportMods(namedUnits).map(mod => ({ ...mod, catalog: definitions.get(mod.definitionId) }));
      const previousSlot = slot.value;
      const previousSet = set.value;
      slot.replaceChildren(new Option('All slots', ''), ...[...slotNames].map(([id, label]) => new Option(label, id)));
      set.replaceChildren(new Option('All sets', ''), ...[...setNames].map(([id, label]) => new Option(label, id)));
      slot.value = catalog ? previousSlot : '';
      set.value = catalog ? previousSet : '';
      slot.disabled = !catalog;
      set.disabled = !catalog;
      catalogStatus.hidden = Boolean(catalog && !catalog.stale);
      catalogStatus.textContent = catalog
        ? 'Slot and set filters use the last available Comlink catalog.'
        : 'Mod definitions are unavailable. You can still rank mods and search by definition ID.';
      const speedMods = mods.filter(mod => mod.speed != null);
      const source = player.source || 'the configured Comlink service';
      const received = new Date(player.fetchedAt || Date.now()).toLocaleString();
      const missing = player.roster.length - availableUnits.length;

      element('player').textContent = (player.name || allyCode) + ' · ' + allyCode;
      element('mod-count').textContent = display(mods.length);
      element('owner-count').textContent = display(availableUnits.filter(unit => unit.equippedMods.length).length);
      element('speed-count').textContent = display(speedMods.length);
      element('max-speed').textContent = display(speedMods.length ? Math.max(...speedMods.map(mod => mod.speed)) : null);
      element('dashboard-link').href = '/?allyCode=' + allyCode;
      input.value = allyCode;
      try { localStorage.setItem(storageKey, allyCode); } catch { /* Storage is optional. */ }
      const url = new URL(location.href);
      url.searchParams.set('allyCode', allyCode);
      history.replaceState(null, '', url);
      status.textContent = 'Loaded from ' + source + ' · ' + received + (missing ? ' · Equipped mod details unavailable for ' + display(missing) + ' units' : '');
      element('report').hidden = false;
      resetPage();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  const requested = new URLSearchParams(location.search).get('allyCode');
  let saved;
  try { saved = localStorage.getItem(storageKey); } catch { /* Storage is optional. */ }
  if (playerCode(requested)) input.value = requested;
  else if (playerCode(saved)) input.value = saved;
  form.requestSubmit();
}

if (typeof document !== 'undefined') setupReport();
