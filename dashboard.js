import { characterPortrait, modSlotBadge } from '/unit-visuals.js';

const element = id => document.getElementById(id);
const number = new Intl.NumberFormat();
const display = value => value == null ? 'Unavailable' : number.format(value);
const input = element('ally-code');
const form = element('lookup');
const submit = form.querySelector('button');
const filter = element('filter');
const status = element('status');
const exportButton = element('export-snapshot');
let roster = [];
let snapshot;
let characters = new Map();
let modDefinitions = new Map();

const initialCode = new URLSearchParams(location.search).get('allyCode');
const validCode = code => /^[1-9]{9}$/.test(code ?? '');
try {
  const savedCode = localStorage.getItem('swgoh-tracker:ally-code');
  if (validCode(savedCode)) input.value = savedCode;
} catch {}
if (validCode(initialCode)) input.value = initialCode;

function updateToolLinks(allyCode) {
  for (const link of document.querySelectorAll('#tools a')) {
    const url = new URL(link.href);
    url.searchParams.set('allyCode', allyCode);
    link.href = url;
  }
}

updateToolLinks(input.value);

exportButton.addEventListener('click', () => {
  if (!snapshot) return;
  const file = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `swgoh-${snapshot.allyCode}-${snapshot.fetchedAt.slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function describeStat(stat) {
  if (stat?.statId == null || stat.value == null) return 'Unavailable';
  const rolls = stat.rolls > 0 ? ` · ${stat.rolls} rolls` : '';
  return `Stat ${stat.statId} · raw value ${stat.value}${rolls}`;
}

function renderMods(cell, unit) {
  if (!unit.equippedMods?.length) {
    cell.textContent = display(unit.mods);
    return;
  }

  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = `View ${unit.mods} equipped ${unit.mods === 1 ? 'mod' : 'mods'}`;
  details.append(summary);
  cell.append(details);

  details.addEventListener('toggle', () => {
    if (!details.open || details.querySelector('ul')) return;
    const list = document.createElement('ul');
    list.className = 'mod-list';
    for (const mod of unit.equippedMods) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      const definition = modDefinitions.get(mod.definitionId);
      if (definition) item.append(modSlotBadge(definition.slot), ' ');
      title.textContent = `Mod ${mod.definitionId ?? 'Unavailable'} · Level ${display(mod.level)} · Tier ID ${display(mod.tier)}`;
      const primary = document.createElement('div');
      primary.textContent = `Primary · ${describeStat(mod.primary)}`;
      const secondary = document.createElement('div');
      secondary.textContent = `Secondary · ${mod.secondaries?.map(describeStat).join(' / ') || (mod.secondaries ? 'None' : 'Unavailable')}`;
      item.append(title, primary, secondary);
      list.append(item);
    }
    details.append(list);
  });
}

function renderRoster() {
  const search = filter.value.trim().toLowerCase();
  const matches = roster.filter(unit => {
    const id = unit.id ?? '';
    return id.toLowerCase().includes(search) || characters.get(id.split(':')[0])?.name.toLowerCase().includes(search);
  });
  element('matches').textContent = `${number.format(matches.length)} of ${number.format(roster.length)} units`;
  element('rows').replaceChildren(...matches.map(unit => {
    const row = document.createElement('tr');
    const cell = document.createElement('th');
    cell.scope = 'row';
    const baseId = unit.id?.split(':')[0];
    const character = characters.get(baseId);
    if (character && snapshot) {
      const link = document.createElement('a');
      link.className = 'unit-label';
      link.href = `/${typeof character.capital === 'boolean' ? 'fleet' : 'builds'}?${new URLSearchParams({ allyCode: snapshot.allyCode, unit: baseId })}`;
      link.append(characterPortrait(character), character.name);
      cell.append(link);
    } else {
      cell.textContent = unit.id ?? 'Unavailable';
    }
    row.append(cell);
    for (const value of [unit.level, unit.stars, unit.gear, unit.relic]) {
      row.insertCell().textContent = display(value);
    }
    renderMods(row.insertCell(), unit);
    return row;
  }));
}

filter.addEventListener('input', renderRoster);

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const allyCode = input.value.replace(/[\s-]/g, '');
  if (!validCode(allyCode)) {
    status.textContent = 'Enter nine digits from 1 to 9.';
    input.focus();
    return;
  }
  submit.disabled = true;
  snapshot = undefined;
  element('overview').hidden = true;
  status.textContent = 'Loading player from Comlink…';
  try {
    const response = await fetch(`/api/player?allyCode=${allyCode}`);
    const player = await response.json();
    if (!response.ok) throw new Error(player.error);
    element('player').textContent = player.name || player.allyCode;
    element('profile').textContent = [
      player.allyCode,
      player.level == null ? null : `Level ${player.level}`,
      player.guild,
    ].filter(Boolean).join(' · ');
    element('units').textContent = display(player.roster?.length);
    element('power').textContent = display(player.power?.total);
    element('mods').textContent = display(player.mods);
    element('datacrons').textContent = display(player.datacrons);
    roster = player.roster ?? [];
    filter.value = '';
    element('roster').hidden = player.roster == null;
    snapshot = player;
    renderRoster();
    updateToolLinks(player.allyCode);
    try { localStorage.setItem('swgoh-tracker:ally-code', player.allyCode); } catch {}
    element('overview').hidden = false;
    status.textContent = `Loaded from Comlink at ${player.source} · ${new Date(player.fetchedAt).toLocaleString()}`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

form.requestSubmit();

fetch('/api/character-builds').then(async response => {
  if (!response.ok) return;
  const data = await response.json();
  characters = new Map([...data.characters, ...(data.ships ?? [])].map(unit => [unit.id, unit]));
  if (snapshot) renderRoster();
}).catch(() => {});

fetch('/api/mod-definitions').then(async response => {
  if (!response.ok) return;
  const data = await response.json();
  modDefinitions = new Map(data.definitions.map(mod => [mod.id, mod]));
}).catch(() => {});
