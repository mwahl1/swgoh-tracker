import { characterPortrait, modSlotBadge } from '/unit-visuals.js';
import { evidenceModes, normalizeEvidenceBundle } from './evidence-data.js';
import { setupAbilityView } from './abilities-view.js';
import { evidenceRecordKey } from './evidence-objective.js';

const byId = id => document.getElementById(id);
const search = byId('build-search');
const character = byId('build-unit');
const gear = byId('build-tier');
const status = byId('build-status');
const profile = byId('build-profile');
const back = byId('back');
const evidenceForm = byId('build-evidence-import');
const evidenceFile = byId('build-evidence-file');
const evidenceStatus = byId('build-evidence-status');
const evidenceFilter = byId('with-evidence');
const contextSelect = byId('build-context');
const contextDetail = byId('build-context-detail');
const evidenceKey = 'swgoh-tracker:build-evidence:v1';
const evidenceSizeLimit = 5 * 1024 * 1024;
const slotNames = ['square', 'arrow', 'diamond', 'triangle', 'circle', 'cross'];
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
const timestamp = iso => `${date.format(new Date(iso))} UTC`;
const params = new URLSearchParams(location.search);
const allyCode = params.get('allyCode');
const showAbilities = setupAbilityView(allyCode);
if (/^[1-9]{9}$/.test(allyCode ?? '')) {
  back.href = `/?allyCode=${allyCode}`;
  byId('evidence-viewer').href = `/evidence?allyCode=${allyCode}`;
}
const statNames = new Map([
  [1, 'Health'], [5, 'Speed'], [16, 'Critical damage'], [17, 'Potency'], [18, 'Tenacity'],
  [28, 'Protection'], [41, 'Offense'], [42, 'Defense'], [48, 'Offense %'], [49, 'Defense %'],
  [52, 'Accuracy'], [53, 'Critical chance'], [54, 'Critical avoidance'], [55, 'Health %'], [56, 'Protection %'],
]);
const stat = id => statNames.get(id) ?? `Stat ID ${id}`;
let characters = [];
let gameCharacters = [];
let sets = new Map();
let evidenceProfiles = new Map();
let contexts = [];
let contextUnit;
let changed = new Set();
const changedOnly = byId('changed-only');

function compareBuilds(data) {
  const label = byId('build-changes');
  label.textContent = 'Build change history starts with the first game version loaded on this browser.';
  if (data.stale) return;
  const key = 'swgoh-tracker:build-history';
  const signatures = Object.fromEntries(data.characters.map(unit => [unit.id, JSON.stringify(
    unit.profiles.map(({ minimumGearTier, sets, primaries, secondaries }) => [
      minimumGearTier, sets, primaries, secondaries,
    ]),
  )]));
  try {
    const history = JSON.parse(localStorage.getItem(key));
    if (history?.version !== data.version) {
      const previous = history?.signatures ?? {};
      const modified = Object.keys(signatures).filter(id => Object.hasOwn(previous, id) && signatures[id] !== previous[id]);
      const added = Object.keys(signatures).filter(id => !Object.hasOwn(previous, id)).length;
      const removed = Object.keys(previous).filter(id => !Object.hasOwn(signatures, id)).length;
      const change = history?.version ? { from: history.version, modified, added, removed } : null;
      localStorage.setItem(key, JSON.stringify({ version: data.version, signatures, change }));
      applyChange(change);
    } else {
      applyChange(history.change);
    }
  } catch {
    label.textContent = 'Build change history is unavailable in this browser.';
  }

  function applyChange(change) {
    if (!change) return;
    changed = new Set(change.modified);
    changedOnly.disabled = !changed.size;
    label.textContent = `Since game version ${change.from} · ${changed.size} recommendation changes · ${change.added} added · ${change.removed} removed`;
  }
}

function appendTo(parent, tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  parent.append(element);
  return element;
}

const append = (tag, value) => appendTo(profile, tag, value);

function showProfile() {
  profile.replaceChildren();
  const unit = characters.find(unit => unit.id === character.value);
  showAbilities(unit);
  if (!unit) {
    append('p', 'No characters match this search.');
    return;
  }
  const heading = append('h2', '');
  heading.className = 'unit-label';
  heading.append(characterPortrait(unit), unit.name);
  append('p', [unit.role, ...(unit.factions ?? []), unit.id].filter(Boolean).join(' · '));
  append('h3', 'In-game recommendations');
  if (!unit.profiles.length) {
    append('p', 'No in-game recommendation is available for this character.');
    return;
  }
  if (!gear.checkValidity() || !gear.value) {
    append('p', 'Enter a gear tier from 1 to 13.');
    return;
  }
  const build = unit.profiles.findLast(item => item.minimumGearTier <= gear.valueAsNumber);
  if (!build) {
    append('p', 'No in-game recommendation is available for this gear tier.');
    return;
  }
  if (build.tip) append('p', build.tip);
  append('h3', 'Mod sets');
  append('p', build.sets.map(set => {
    const definition = sets.get(set.modSetId);
    const pieces = definition ? ` (${definition.requiredPieces} pieces each)` : '';
    return `${set.quantity} × ${definition?.label || `Set ${set.modSetId}`}${pieces}`;
  }).join(' · ') || 'Unavailable');
  append('h3', 'Primary stats by slot');
  const slots = append('ul', '');
  for (const primary of build.primaries) {
    const row = document.createElement('li');
    row.append(modSlotBadge(primary.slot), ` · ${primary.stat.map(stat).join(' or ')}`);
    slots.append(row);
  }
  append('h3', 'Secondary stat priorities');
  append('p', build.secondaries.map(stat).join(' → ') || 'Unavailable');
}

function filterCharacters() {
  const query = search.value.trim().toLowerCase();
  const match = characters.filter(unit => (!changedOnly.checked || changed.has(unit.id)) &&
    (!evidenceFilter.checked || evidenceProfiles.has(unit.id)) &&
    [unit.name, unit.id].some(value => value.toLowerCase().includes(query)));
  const previous = character.value || params.get('unit');
  character.replaceChildren(...match.map(unit => new Option(unit.name, unit.id)));
  if (match.some(unit => unit.id === previous)) character.value = previous;
  character.disabled = !match.length;
  showCharacter();
}

function showCharacter() {
  showProfile();
  showContexts();
}

function showContexts() {
  byId('build-contexts').hidden = evidenceProfiles.size === 0;
  const selected = contextUnit === character.value ? contextSelect.value : '';
  contextUnit = character.value;
  contexts = evidenceProfiles.get(contextUnit) ?? [];
  byId('build-context-count').textContent = contexts.length
    ? `${number.format(contexts.length)} matching ${contexts.length === 1 ? 'profile' : 'profiles'}. Choose one to see the observations for its cohort.`
    : contextUnit ? 'This character has no profiles in the open export.' : 'Select a character to find matching profiles.';
  byId('build-context-control').hidden = !contexts.length;
  contextSelect.replaceChildren(new Option('Choose a profile', ''), ...contexts.map((record, index) =>
    new Option([record.label, evidenceModes[record.mode], record.cohort.label, timestamp(record.observedAt)].join(' · '), index)));
  if (selected !== '' && Number(selected) < contexts.length) contextSelect.value = selected;
  showContextDetail();
}

function showContextDetail() {
  contextDetail.replaceChildren();
  if (contextSelect.value === '') return;
  const record = contexts[Number(contextSelect.value)];
  if (!record) return;
  const appendDetail = (tag, text) => appendTo(contextDetail, tag, text);
  appendDetail('h3', record.label);
  appendDetail('p', [
    evidenceModes[record.mode], record.season ? `Season ${record.season}` : null,
    record.cohort.label, record.cohort.league, `${number.format(record.sampleSize)} in sample`,
    `Observed ${timestamp(record.observedAt)}`,
  ].filter(Boolean).join(' · '));
  if (record.usagePercent !== null) appendDetail('p', `${number.format(record.usagePercent)}% observed usage in this cohort`);

  function detailList(title, items, ordered = false) {
    if (items.length === 0) return;
    appendDetail('h4', title);
    const group = appendDetail(ordered ? 'ol' : 'ul', '');
    for (const item of items) {
      const row = appendTo(group, 'li', '');
      row.append(...item);
    }
  }

  detailList('Reported mod sets', record.sets.map(set => [`${set.name} · ${set.pieces} pieces`]));
  detailList('Observed primary stats', record.primaries.map(primary => [
    modSlotBadge(slotNames.indexOf(primary.slot) + 2),
    ` · ${primary.stat}${primary.observedPercent === null ? '' : ` · ${number.format(primary.observedPercent)}%`}`,
  ]));
  detailList('Reported secondary priorities', record.secondaries.map(secondary => [secondary]), true);
  detailList('Reported stat targets', record.targets.map(target => [`${target.stat} · ${number.format(target.value)} ${target.unit}`]));
  if (record.sets.length || record.primaries.length || record.secondaries.length) {
    const use = appendDetail('button', 'Optimize with this profile');
    use.type = 'button';
    use.addEventListener('click', () => {
      try {
        sessionStorage.setItem('swgoh-tracker:optimizer-context:v1', evidenceRecordKey(record));
        const query = new URLSearchParams({ unit: record.unitId, objective: 'imported' });
        if (/^[1-9]{9}$/.test(allyCode ?? '')) query.set('allyCode', allyCode);
        location.assign(`/optimizer?${query}`);
      } catch {
        evidenceStatus.textContent = 'This browser could not share the selected profile with the optimizer.';
      }
    });
  }
}

function refreshCharacters() {
  const units = new Map(gameCharacters.map(unit => [unit.id, unit]));
  for (const [id, records] of evidenceProfiles) {
    if (!units.has(id)) {
      units.set(id, { id, name: records.find(record => record.unitName)?.unitName ?? id, profiles: [] });
    }
  }
  characters = [...units.values()].sort((left, right) => left.name.localeCompare(right.name));
  byId('build-browser').hidden = characters.length === 0;
  filterCharacters();
}

function openEvidence(raw) {
  if (raw.length > evidenceSizeLimit) throw new Error('Choose an evidence JSON file no larger than 5 MB.');
  let value;
  try { value = JSON.parse(raw); } catch { throw new Error('The file could not be read as JSON.'); }
  const bundle = normalizeEvidenceBundle(value);
  if (!bundle.records.length) throw new Error('Choose an evidence export with mod profiles.');
  evidenceProfiles = new Map();
  for (const record of bundle.records.toSorted((left, right) => right.observedAt.localeCompare(left.observedAt))) {
    if (!evidenceProfiles.has(record.unitId)) evidenceProfiles.set(record.unitId, []);
    evidenceProfiles.get(record.unitId).push(record);
  }
  contextUnit = undefined;
  const provider = byId('build-evidence-provider');
  provider.href = bundle.source.url;
  provider.textContent = bundle.source.provider;
  byId('build-evidence-source-date').textContent = ` · Exported ${timestamp(bundle.exportedAt)} · Permission reference from export ${bundle.source.permission.reference}`;
  byId('build-evidence-source').hidden = false;
  byId('with-evidence-label').hidden = false;
  byId('clear-build-evidence').hidden = false;
  const count = number.format(bundle.records.length);
  const units = number.format(evidenceProfiles.size);
  evidenceStatus.textContent = `Opened ${count} mod ${bundle.records.length === 1 ? 'profile' : 'profiles'} across ${units} ${evidenceProfiles.size === 1 ? 'character' : 'characters'}.`;
  refreshCharacters();
}

evidenceForm.addEventListener('submit', async event => {
  event.preventDefault();
  const file = evidenceFile.files[0];
  const open = byId('open-build-evidence');
  if (!file || open.disabled) return;
  open.disabled = true;
  byId('clear-build-evidence').disabled = true;
  try {
    if (file.size > evidenceSizeLimit) throw new Error('Choose an evidence JSON file no larger than 5 MB.');
    const raw = await file.text();
    openEvidence(raw);
    try { sessionStorage.setItem(evidenceKey, raw); } catch {
      evidenceStatus.textContent += ' This tab could not retain the export across reloads.';
    }
    evidenceForm.reset();
  } catch (error) {
    evidenceStatus.textContent = evidenceProfiles.size ? `${error.message} The previous export is still open.` : error.message;
  } finally {
    open.disabled = false;
    byId('clear-build-evidence').disabled = false;
  }
});

byId('clear-build-evidence').addEventListener('click', () => {
  evidenceProfiles = new Map();
  contextUnit = undefined;
  evidenceFilter.checked = false;
  byId('build-evidence-provider').removeAttribute('href');
  byId('build-evidence-source').hidden = true;
  byId('with-evidence-label').hidden = true;
  byId('clear-build-evidence').hidden = true;
  try { sessionStorage.removeItem(evidenceKey); } catch {}
  evidenceStatus.textContent = 'Evidence cleared.';
  evidenceForm.reset();
  refreshCharacters();
  evidenceFile.focus();
});

search.addEventListener('input', filterCharacters);
character.addEventListener('change', showCharacter);
gear.addEventListener('input', showProfile);
changedOnly.addEventListener('change', filterCharacters);
evidenceFilter.addEventListener('change', filterCharacters);
contextSelect.addEventListener('change', showContextDetail);

try {
  const rawEvidence = sessionStorage.getItem(evidenceKey);
  if (rawEvidence) openEvidence(rawEvidence);
} catch (error) {
  evidenceStatus.textContent = error.message;
}

try {
  const response = await fetch('/api/character-builds');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  gameCharacters = data.characters;
  sets = new Map(data.sets.map(set => [set.id, set]));
  compareBuilds(data);
  status.textContent = `${gameCharacters.length} characters · Comlink game data ${data.version} · ${new Date(data.fetchedAt).toLocaleString()}${data.stale ? ' · Cached data' : ''}${data.localized ? '' : ' · Names unavailable'}`;
  refreshCharacters();
} catch (error) {
  status.textContent = error.message;
}
