const element = id => document.getElementById(id);
const number = new Intl.NumberFormat();
const display = value => value == null ? 'Unavailable' : number.format(value);
const input = element('ally-code');
const form = element('lookup');
const submit = form.querySelector('button');
const filter = element('filter');
const status = element('status');
let roster = [];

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
  const matches = roster.filter(unit => (unit.id ?? '').toLowerCase().includes(search));
  element('matches').textContent = `${number.format(matches.length)} of ${number.format(roster.length)} units`;
  element('rows').replaceChildren(...matches.map(unit => {
    const row = document.createElement('tr');
    const cell = document.createElement('th');
    cell.scope = 'row';
    cell.textContent = unit.id ?? 'Unavailable';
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
  if (!/^[1-9]{9}$/.test(allyCode)) {
    status.textContent = 'Enter nine digits from 1 to 9.';
    input.focus();
    return;
  }
  submit.disabled = true;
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
    element('mods').textContent = display(player.mods);
    element('datacrons').textContent = display(player.datacrons);
    roster = player.roster ?? [];
    filter.value = '';
    element('roster').hidden = player.roster == null;
    renderRoster();
    element('overview').hidden = false;
    status.textContent = `Loaded from Comlink at ${player.source} · ${new Date().toLocaleString()}`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

form.requestSubmit();
