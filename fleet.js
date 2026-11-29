import { characterPortrait } from './unit-visuals.js';

const allyCodePattern = /^[1-9]{9}$/;
const storagePrefix = 'swgoh-tracker:fleets:v1:';
const baseId = id => id?.split(':')[0];
const defaultGoals = { shipStars: 7, shipLevel: 85, crewStars: 7, crewGear: 12 };

export function buildFleetRoster(roster, ships, characters) {
  const observed = new Map();
  for (const unit of roster) {
    if (typeof unit.id !== 'string' || unit.stars === 0) continue;
    const id = baseId(unit.id);
    const previous = observed.get(id);
    if (!previous || (unit.stars ?? 0) > (previous.stars ?? 0) ||
        (unit.stars === previous.stars && (unit.level ?? 0) > (previous.level ?? 0))) observed.set(id, unit);
  }
  const crewById = new Map(characters.map(character => [character.id, character]));
  const owned = new Map();
  for (const ship of ships) {
    const unit = observed.get(ship.id);
    if (!unit) continue;
    const crew = Array.isArray(ship.crew) ? [...new Set(ship.crew)].map(id => ({
      id, name: crewById.get(id)?.name ?? id, unit: observed.get(id),
    })) : null;
    owned.set(ship.id, { ...ship, crew, unit });
  }
  return owned;
}

function shipGaps(ship, goals) {
  const gaps = [];
  const compare = (name, value, target, field) => {
    if (target == null) return;
    if (value == null) gaps.push(`${name} · ${field} unavailable`);
    else if (value < target) gaps.push(`${name} · ${field} ${value} → ${target}`);
  };
  compare('Ship', ship.unit.stars, goals.shipStars, 'stars');
  compare('Ship', ship.unit.level, goals.shipLevel, 'level');
  if (ship.crew === null) gaps.push('Crew definitions unavailable');
  for (const crew of ship.crew ?? []) {
    if (!crew.unit) gaps.push(`${crew.name} · absent from roster`);
    else {
      compare(crew.name, crew.unit.stars, goals.crewStars, 'stars');
      compare(crew.name, crew.unit.gear, goals.crewGear, 'gear');
    }
  }
  return gaps;
}

export function evaluateFleet({ capital, starters, reserves, capacity }, owned, goals = {}) {
  const errors = [];
  if (!owned.get(capital)?.capital) errors.push('Select an owned capital ship.');
  if (starters.length !== 3 || starters.some(id => !id)) errors.push('Select exactly three starters.');
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > 4 || reserves.length > capacity) {
    errors.push('The selected reinforcement slots exceed the available capacity.');
  }
  const selected = [capital, ...starters, ...reserves].filter(Boolean);
  const distinct = [...new Set(selected)];
  if (distinct.length !== selected.length) errors.push('Use each ship only once.');
  for (const id of distinct) {
    if (!owned.has(id)) errors.push(`${id} is outside the owned fleet.`);
  }
  for (const id of [...starters, ...reserves]) {
    if (owned.get(id)?.capital) errors.push('Starter and reinforcement slots require combat ships.');
  }
  const gaps = new Map(distinct.filter(id => owned.has(id)).map(id => [id, shipGaps(owned.get(id), goals)]));
  return { valid: !errors.length, errors, gaps };
}

function listNode(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function crewLabel(crew) {
  if (!crew.unit) return `${crew.name} · absent from roster`;
  const { stars, level, gear, relic } = crew.unit;
  const markers = [stars != null ? `${stars}★` : '', level != null ? `Lv ${level}` : '',
    gear != null ? `G${gear}` : '', relic >= 3 ? `Relic ${relic - 2}` : ''].filter(Boolean);
  return `${crew.name} · ${markers.join(' / ') || 'progression unavailable'}`;
}

async function readJson(path) {
  const response = await fetch(path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load fleet data.');
  return data;
}

function validSaved(record) {
  const id = value => typeof value === 'string' && value.length > 0;
  return id(record?.id) && id(record?.name) && id(record.formation?.capital) &&
    Array.isArray(record.formation?.starters) && record.formation.starters.length === 3 &&
    record.formation.starters.every(id) && Array.isArray(record.formation.reserves) &&
    record.formation.reserves.length <= 4 && record.formation.reserves.every(id) &&
    Number.isInteger(record.formation.capacity) && record.formation.capacity >= 0 && record.formation.capacity <= 4;
}

async function initialize() {
  const element = id => document.getElementById(`fleet-${id}`);
  const allyInput = element('ally');
  const status = element('status');
  const name = element('name');
  const save = element('save');
  const editStatus = element('edit-status');
  const params = new URLSearchParams(location.search);
  let savedCode;
  try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
  const allyCode = [params.get('allyCode'), savedCode, '578459869'].find(value => allyCodePattern.test(value ?? ''));
  const storageKey = storagePrefix + allyCode;
  allyInput.value = allyCode;
  element('back').href = `/?allyCode=${allyCode}`;
  element('lookup').addEventListener('submit', event => {
    event.preventDefault();
    const next = allyInput.value.trim().replace(/[\s-]/g, '');
    if (!allyCodePattern.test(next)) {
      status.textContent = 'Enter a valid nine-digit ally code.';
      return;
    }
    const target = `/fleet?allyCode=${next}`;
    if (next === allyCode) location.reload();
    else location.assign(target);
  });
  status.textContent = 'Loading owned ships and crew from Comlink…';
  const [player, catalog] = await Promise.all([readJson(`/api/player?allyCode=${allyCode}`), readJson('/api/character-builds')]);
  if (!Array.isArray(player.roster) || !Array.isArray(catalog.ships) || !Array.isArray(catalog.characters)) {
    throw new Error('Fleet data is unavailable in the current Comlink snapshot.');
  }
  const owned = buildFleetRoster(player.roster, catalog.ships, catalog.characters);
  const entries = [...owned.values()].sort((a, b) => a.name.localeCompare(b.name));
  const capitals = entries.filter(ship => ship.capital);
  const combat = entries.filter(ship => !ship.capital);
  status.textContent = [player.name ?? allyCode, `${capitals.length} capital ships`, `${combat.length} combat ships`,
    `Comlink snapshot ${new Date(player.fetchedAt).toLocaleString()}`, catalog.stale ? 'Cached ship definitions' : ''].filter(Boolean).join(' · ');

  let saved = [];
  try {
    localStorage.setItem('swgoh-tracker:ally-code', allyCode);
    const records = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(records)) saved = records.filter(validSaved);
  } catch {
    editStatus.textContent = 'Fleet storage is unavailable for this browser.';
  }
  let editingId;

  function addSlot(container, label, choices) {
    const card = listNode('div', '', 'fleet-choice');
    const field = listNode('label', label);
    const select = document.createElement('select');
    select.add(new Option('Choose ship', ''));
    for (const ship of choices) select.add(new Option(ship.name, ship.id));
    const visual = listNode('div', '', 'fleet-selection');
    field.append(select);
    card.append(field, visual);
    container.append(card);
    return { card, select, visual };
  }

  const capitalSlot = addSlot(element('capital'), 'Fleet commander', capitals);
  const starters = Array.from({ length: 3 }, (_, index) => addSlot(element('starters'), `Starter ${index + 1}`, combat));
  const reserves = Array.from({ length: 4 }, (_, index) => addSlot(element('reserves'), `Reserve ${index + 1}`, combat));
  const capacity = element('capacity');
  const goalFields = {
    shipStars: element('ship-stars'), shipLevel: element('ship-level'),
    crewStars: element('crew-stars'), crewGear: element('crew-gear'),
  };

  function currentFormation() {
    return {
      capital: capitalSlot.select.value, starters: starters.map(slot => slot.select.value),
      reserves: reserves.slice(0, Number(capacity.value)).map(slot => slot.select.value).filter(Boolean),
      capacity: Number(capacity.value),
    };
  }

  function currentGoals() {
    return Object.fromEntries(Object.entries(goalFields).map(([key, input]) => [
      key, input.validity.valid ? input.valueAsNumber : defaultGoals[key],
    ]));
  }

  function renderFormation() {
    const formation = currentFormation();
    const selected = [...formation.starters, ...formation.reserves].filter(Boolean);
    const goals = currentGoals();
    const { valid, errors, gaps } = evaluateFleet(formation, owned, goals);
    for (const [index, slot] of reserves.entries()) {
      slot.card.hidden = index >= formation.capacity;
      if (slot.card.hidden) slot.select.value = '';
      slot.select.disabled = slot.card.hidden;
    }
    for (const slot of [capitalSlot, ...starters, ...reserves]) {
      const id = slot.select.value;
      for (const option of slot.select.options) {
        option.disabled = Boolean(option.value && option.value !== id && selected.includes(option.value));
      }
      const ship = owned.get(id);
      slot.visual.replaceChildren();
      if (!ship) continue;
      const problems = gaps.get(id) ?? [];
      const markers = `${ship.unit.stars != null ? `${ship.unit.stars}★` : 'Stars unavailable'} · ${problems.length ? `${problems.length} gaps` : 'Goals met'}`;
      slot.visual.append(characterPortrait(ship), listNode('span', markers));
    }
    element('issues').hidden = !errors.length;
    element('issues').replaceChildren(...errors.map(error => listNode('li', error)));
    const meets = [...gaps.values()].filter(issues => !issues.length).length;
    element('readiness').textContent = gaps.size
      ? `${meets} of ${gaps.size} selected ships meet the progression goals.`
      : 'Choose ships to check their progression.';
    save.disabled = !valid;
    save.textContent = editingId ? 'Update formation' : 'Save formation';
  }

  function renderRoster() {
    const query = element('search').value.trim().toLowerCase();
    const kind = element('kind').value;
    const goals = currentGoals();
    const filtered = entries.filter(ship => (kind === 'all' || ship.capital === (kind === 'capital')) &&
      [ship.name, ...(ship.crew ?? []).map(crew => crew.name)].some(label => label.toLowerCase().includes(query)));
    element('matches').textContent = `${filtered.length} of ${entries.length} owned ships`;
    element('roster').replaceChildren(...filtered.map(ship => {
      const item = listNode('li', '', 'fleet-card');
      const title = listNode('div', '', 'fleet-ship-title');
      title.append(characterPortrait(ship), listNode('h3', ship.name));
      const stats = [ship.capital ? 'Capital ship' : 'Combat ship', ship.unit.stars != null ? `${ship.unit.stars}★` : 'Stars unavailable',
        ship.unit.level != null ? `Lv ${ship.unit.level}` : 'Level unavailable'];
      const gaps = shipGaps(ship, goals);
      const details = document.createElement('details');
      details.append(listNode('summary', gaps.length ? `Crew and ${gaps.length} progression gaps` : 'Crew and progression'));
      const labels = ship.crew === null ? ['Crew definitions unavailable'] :
        ship.crew.length ? ship.crew.map(crewLabel) : ['No crew required'];
      const crew = document.createElement('ul');
      crew.append(...labels.map(label => listNode('li', label)));
      details.append(crew);
      if (gaps.length) {
        const issueList = document.createElement('ul');
        issueList.append(...gaps.map(gap => listNode('li', gap)));
        details.append(issueList);
      }
      item.append(title, listNode('p', stats.join(' · ')), details);
      return item;
    }));
  }

  function updateStorage(records) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records));
      saved = records;
      return true;
    } catch {
      editStatus.textContent = 'Could not save fleet changes on this device.';
      return false;
    }
  }

  function assign(slot, id) {
    slot.select.value = id && owned.has(id) ? id : '';
  }

  function loadFormation(record) {
    editingId = record.id;
    name.value = record.name;
    capacity.value = record.formation.capacity;
    assign(capitalSlot, record.formation.capital);
    starters.forEach((slot, index) => assign(slot, record.formation.starters[index]));
    reserves.forEach((slot, index) => assign(slot, record.formation.reserves[index]));
    for (const [key, input] of Object.entries(goalFields)) {
      input.value = record.goals?.[key] ?? defaultGoals[key];
      if (!input.validity.valid) input.value = defaultGoals[key];
    }
    const readiness = evaluateFleet(record.formation, owned);
    editStatus.textContent = readiness.valid ? `Loaded ${record.name}.` : `Loaded with roster changes. ${readiness.errors.join(' ')}`;
    renderFormation();
    renderRoster();
    name.focus();
  }

  function renderSaved() {
    const container = element('saved');
    container.replaceChildren();
    if (!saved.length) container.append(listNode('p', 'Save a lineup to reopen it for this ally code.'));
    for (const record of saved) {
      const row = listNode('article', '', 'fleet-saved-row');
      const actions = listNode('div', '', 'controls');
      const open = listNode('button', 'Open');
      const remove = listNode('button', 'Delete', 'secondary-action');
      open.type = remove.type = 'button';
      open.setAttribute('aria-label', `Open ${record.name}`);
      remove.setAttribute('aria-label', `Delete ${record.name}`);
      open.addEventListener('click', () => loadFormation(record));
      remove.addEventListener('click', () => {
        if (!updateStorage(saved.filter(item => item.id !== record.id))) return;
        if (editingId === record.id) editingId = undefined;
        editStatus.textContent = `Deleted ${record.name}.`;
        renderSaved();
        renderFormation();
      });
      actions.append(open, remove);
      const capital = owned.get(record.formation.capital)?.name ?? record.formation.capital;
      row.append(listNode('h3', record.name), listNode('p',
        `${capital} · 3 starters · ${record.formation.reserves.length} reinforcements`), actions);
      container.append(row);
    }
  }

  element('form').addEventListener('submit', event => {
    event.preventDefault();
    const formation = currentFormation();
    if (!name.value.trim() || !evaluateFleet(formation, owned).valid) return;
    const record = { id: editingId ?? crypto.randomUUID(), name: name.value.trim(), formation, goals: currentGoals() };
    const records = editingId ? saved.map(item => item.id === editingId ? record : item) : [...saved, record];
    if (updateStorage(records)) {
      editingId = record.id;
      editStatus.textContent = `Saved ${record.name} for this account on this device.`;
      renderSaved();
      renderFormation();
    }
  });
  element('new').addEventListener('click', () => {
    editingId = undefined;
    element('form').reset();
    editStatus.textContent = 'New formation.';
    renderFormation();
    renderRoster();
  });
  for (const slot of [capitalSlot, ...starters, ...reserves]) slot.select.addEventListener('change', renderFormation);
  capacity.addEventListener('change', renderFormation);
  for (const input of Object.values(goalFields)) input.addEventListener('input', () => {
    renderFormation();
    renderRoster();
  });
  element('search').addEventListener('input', renderRoster);
  element('kind').addEventListener('change', renderRoster);

  renderSaved();
  renderFormation();
  renderRoster();
  element('workspace').hidden = false;
}

if (typeof document !== 'undefined' && document.getElementById('fleet-lookup')) {
  initialize().catch(error => { document.getElementById('fleet-status').textContent = error.message; });
}
