const byId = id => document.getElementById(id);
const search = byId('build-search');
const character = byId('build-unit');
const gear = byId('build-tier');
const status = byId('build-status');
const profile = byId('build-profile');
const back = byId('back');
const params = new URLSearchParams(location.search);
const allyCode = params.get('allyCode');
if (/^[1-9]{9}$/.test(allyCode ?? '')) back.href = `/?allyCode=${allyCode}`;
const slotNames = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const statNames = new Map([
  [1, 'Health'], [5, 'Speed'], [16, 'Critical damage'], [17, 'Potency'], [18, 'Tenacity'],
  [28, 'Protection'], [41, 'Offense'], [42, 'Defense'], [48, 'Offense %'], [49, 'Defense %'],
  [52, 'Accuracy'], [53, 'Critical chance'], [54, 'Critical avoidance'], [55, 'Health %'], [56, 'Protection %'],
]);
const stat = id => statNames.get(id) ?? `Stat ID ${id}`;
let characters;
let sets;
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

function append(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  profile.append(element);
  return element;
}

function showProfile() {
  profile.replaceChildren();
  const unit = characters.find(unit => unit.id === character.value);
  if (!unit) {
    append('p', 'No characters match this search.');
    return;
  }
  append('h2', unit.name);
  append('p', [unit.id, unit.role].filter(Boolean).join(' · '));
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
    row.textContent = `${slotNames[primary.slot - 2] ?? `Slot ${primary.slot}`} · ${primary.stat.map(stat).join(' or ')}`;
    slots.append(row);
  }
  append('h3', 'Secondary stat priorities');
  append('p', build.secondaries.map(stat).join(' → ') || 'Unavailable');
}

function filterCharacters() {
  const query = search.value.trim().toLowerCase();
  const match = characters.filter(unit => (!changedOnly.checked || changed.has(unit.id)) &&
    [unit.name, unit.id].some(value => value.toLowerCase().includes(query)));
  const previous = character.value || params.get('unit');
  character.replaceChildren(...match.map(unit => new Option(unit.name, unit.id)));
  if (match.some(unit => unit.id === previous)) character.value = previous;
  character.disabled = !match.length;
  showProfile();
}

search.addEventListener('input', filterCharacters);
character.addEventListener('change', showProfile);
gear.addEventListener('input', showProfile);
changedOnly.addEventListener('change', filterCharacters);

try {
  const response = await fetch('/api/character-builds');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  characters = data.characters.sort((first, second) => first.name.localeCompare(second.name));
  sets = new Map(data.sets.map(set => [set.id, set]));
  compareBuilds(data);
  status.textContent = `${characters.length} characters · Comlink game data ${data.version} · ${new Date(data.fetchedAt).toLocaleString()}${data.stale ? ' · Cached data' : ''}${data.localized ? '' : ' · Names unavailable'}`;
  filterCharacters();
  byId('build-browser').hidden = false;
} catch (error) {
  status.textContent = error.message;
}
