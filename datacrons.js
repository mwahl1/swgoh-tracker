const validCode = /^[1-9]{9}$/;
const activeKey = 'swgoh-tracker:ally-code';
const countFormat = new Intl.NumberFormat();
const setOrder = new Intl.Collator(undefined, { numeric: true });

function integer(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function tags(values) {
  return Array.isArray(values) ? [...new Set(values.filter(text))] : [];
}

function flag(value) {
  return typeof value === 'boolean' ? value : null;
}

function setId(value) {
  if (integer(value) != null) return String(value);
  return typeof value === 'string' && /^\d+$/.test(value) ? value : null;
}

function normalizeAffix(entry, descriptions) {
  const id = text(entry.abilityId);
  const statType = integer(entry.statType);
  const value = entry.statValue;
  const statValue = text(value) ?? (Number.isSafeInteger(value) ? String(value) : null);
  const raw = descriptions && id && Object.hasOwn(descriptions, id) ? descriptions[id] : null;
  return {
    kind: id ? 'ability' : statType && statValue != null ? 'stat' : 'unknown',
    abilityId: id,
    description: text(raw) ?? text(raw?.description),
    targetRule: text(entry.targetRule),
    tags: tags(entry.tag),
    statType,
    statValue,
    unitTier: integer(entry.requiredUnitTier),
    relicTier: integer(entry.requiredRelicTier),
  };
}

export function normalizeDatacrons(data) {
  if (!Array.isArray(data?.datacrons)) throw new Error('Comlink did not include a datacron list.');
  const names = new Map();
  for (const set of Array.isArray(data.sets) ? data.sets : []) {
    const id = setId(set?.id);
    const name = text(set?.name);
    if (id !== null && name) names.set(id, name);
  }
  return data.datacrons.map(entry => {
    if (!entry || typeof entry !== 'object') throw new Error('Comlink returned an invalid datacron entry.');
    const id = setId(entry.setId);
    const affixes = Array.isArray(entry.affix)
      ? entry.affix.map(affix => normalizeAffix(affix ?? {}, data.abilityDescriptions))
      : null;
    return {
      id: text(entry.id),
      setId: id,
      setName: names.get(id) ?? (id !== null ? `Set ${id}` : 'Set unavailable'),
      templateId: text(entry.templateId),
      level: integer(entry.level),
      locked: flag(entry.locked),
      focused: flag(entry.focused),
      rerolls: integer(entry.rerollCount),
      tags: tags(entry.tag),
      affixes,
    };
  });
}

function searchable(value) {
  return String(value ?? '').toLowerCase().replace(/[\s_-]/g, '');
}

export function matchDatacron(datacron, { set = '', affix = '', state = '', query = '' } = {}) {
  if (set && set !== (datacron.setId ?? 'unknown')) return false;
  const states = {
    locked: datacron.locked === true,
    unlocked: datacron.locked === false,
    focused: datacron.focused === true,
    standard: datacron.focused === false,
    unknown: datacron.locked == null || datacron.focused == null,
  };
  if (state && !states[state]) return false;
  const affixes = datacron.affixes?.filter(item => !affix || item.kind === affix) ?? [];
  if (affix && !affixes.length) return false;
  const needle = searchable(query);
  if (!needle) return true;
  const match = value => searchable(value).includes(needle);
  return [datacron.id, datacron.setId, datacron.setName, datacron.templateId, ...datacron.tags].some(match) ||
    affixes.some(item => [item.abilityId, item.targetRule, item.statType, item.statValue, item.description, ...item.tags].some(match));
}

function create(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function renderAffix(affix) {
  const row = create('li');
  const title = affix.abilityId ?? (affix.kind === 'stat' ? `Stat ID ${affix.statType}` : 'Affix type unavailable');
  row.append(create('strong', title));
  if (affix.description) row.append(create('p', affix.description));
  if (affix.tags.length) row.append(create('p', `Target tags · ${affix.tags.join(', ')}`));
  if (affix.targetRule) row.append(create('p', `Target rule · ${affix.targetRule}`));
  if (affix.statValue != null && (affix.kind !== 'ability' || affix.statValue !== '0')) {
    row.append(create('p', `Raw stat value · ${affix.statValue}`));
  }
  const requirements = [
    affix.unitTier != null ? `unit tier ${affix.unitTier}` : '',
    affix.relicTier != null ? `relic tier ${affix.relicTier}` : '',
  ].filter(Boolean);
  if (requirements.length) row.append(create('p', `Reported requirement IDs · ${requirements.join(' · ')}`));
  return row;
}

function renderCard(datacron) {
  const card = create('article', null, 'build-profile datacron-card');
  card.dataset.focused = String(datacron.focused);
  const title = datacron.setId == null || datacron.setName === `Set ${datacron.setId}`
    ? datacron.setName
    : `${datacron.setName} · Set ${datacron.setId}`;
  const states = create('ul', null, 'datacron-state');
  states.append(
    create('li', datacron.focused == null ? 'Focus unavailable' : datacron.focused ? 'Focused' : 'Standard'),
    create('li', datacron.locked == null ? 'Lock unavailable' : datacron.locked ? 'Locked' : 'Unlocked'),
  );
  const affixCount = datacron.affixes?.length;
  if (datacron.level != null) states.append(create('li', `Level ${datacron.level}`));
  states.append(create('li', affixCount == null ? 'Affixes unavailable' : `${affixCount} reported affixes`));
  card.append(create('h3', title), states);
  if (datacron.tags.length) card.append(create('p', `Target tags · ${datacron.tags.join(', ')}`));
  if (datacron.rerolls != null) card.append(create('p', `Reported rerolls · ${datacron.rerolls}`));
  if (datacron.templateId) card.append(create('small', datacron.templateId));
  if (affixCount || datacron.id) {
    const details = create('details');
    details.append(create('summary', affixCount ? 'Inspect affixes' : 'Inspect details'));
    if (datacron.id) details.append(create('p', `Instance ID · ${datacron.id}`, 'source-note'));
    if (affixCount) {
      const list = create('ol', null, 'datacron-affixes');
      list.append(...datacron.affixes.map(renderAffix));
      details.append(list);
    }
    card.append(details);
  }
  return card;
}

function initialize() {
  const element = id => document.getElementById(id);
  const form = element('lookup');
  const input = element('ally-code');
  const button = form.querySelector('button');
  const status = element('status');
  const inventory = element('inventory');
  const set = element('set-filter');
  const affix = element('affix-filter');
  const state = element('state-filter');
  const search = element('search');
  let rows = [];

  function render() {
    const filters = { set: set.value, affix: affix.value, state: state.value, query: search.value };
    const matches = rows.filter(row => matchDatacron(row, filters));
    element('cards').replaceChildren(...matches.map(renderCard));
    element('matches').textContent = rows.length
      ? `${countFormat.format(matches.length)} of ${countFormat.format(rows.length)} datacrons`
      : 'Comlink reported no datacrons for this account.';
  }

  for (const field of [set, affix, state]) field.addEventListener('change', render);
  search.addEventListener('input', render);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const allyCode = input.value.replace(/[\s-]/g, '');
    if (!validCode.test(allyCode)) {
      status.textContent = 'Enter nine digits from 1 to 9.';
      return;
    }
    input.disabled = button.disabled = true;
    inventory.hidden = true;
    status.textContent = 'Loading datacrons from Comlink…';
    try {
      const response = await fetch(`/api/datacrons?allyCode=${allyCode}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Comlink did not return a datacron snapshot.');
      if (data.allyCode !== allyCode) throw new Error('Comlink returned a different account.');
      rows = normalizeDatacrons(data);
      rows.sort((first, second) => setOrder.compare(first.setId ?? '', second.setId ?? '') ||
        (second.affixes?.length ?? -1) - (first.affixes?.length ?? -1));
      const sets = new Map(rows.map(row => [row.setId ?? 'unknown', row.setName]));
      set.replaceChildren(new Option('All sets', ''), ...[...sets].map(([id, name]) => new Option(name, id)));
      affix.selectedIndex = state.selectedIndex = 0;
      search.value = '';
      element('account').textContent = data.name ? `${data.name} · ${allyCode}` : allyCode;
      element('datacron-count').textContent = countFormat.format(rows.length);
      element('set-count').textContent = countFormat.format([...sets.keys()].filter(id => id !== 'unknown').length);
      element('focused-count').textContent = countFormat.format(rows.filter(row => row.focused === true).length);
      const date = typeof data.fetchedAt === 'string' ? new Date(data.fetchedAt) : null;
      const stamp = Number.isFinite(date?.getTime()) ? date.toLocaleString() : 'Capture time unavailable';
      element('source').textContent = `Comlink snapshot · ${data.source ?? 'Source unavailable'} · ${stamp}`;
      element('back').href = `/?allyCode=${allyCode}`;
      const url = new URL(location.href);
      url.searchParams.set('allyCode', allyCode);
      history.replaceState(null, '', url);
      try { localStorage.setItem(activeKey, allyCode); } catch {}
      render();
      inventory.hidden = false;
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.disabled = button.disabled = false;
    }
  });

  let saved;
  try { saved = localStorage.getItem(activeKey); } catch {}
  const requested = new URLSearchParams(location.search).get('allyCode');
  input.value = [requested, saved, input.value].find(code => validCode.test(code ?? ''));
  form.requestSubmit();
}

if (typeof document !== 'undefined') initialize();
