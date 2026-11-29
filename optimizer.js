import { recommendMods } from '/optimize.js';
import { modSlotBadge } from '/unit-visuals.js';
import { normalizeEvidenceBundle } from '/evidence-data.js';
import { evidenceObjective, evidenceRecordKey } from '/evidence-objective.js';
import { mergeStoredInventory, readInventory } from '/inventory-data.js';

const element = id => document.getElementById(id);
const status = element('status');
const form = element('optimizer');
const dropdown = element('target');
const plan = element('plan');
const comparison = element('stat-comparison');
const compareButton = element('compare-stats');
const statStatus = element('stat-status');
const statResults = element('stat-results');
const statRows = element('stat-rows');
const statSource = element('stat-source');
const params = new URLSearchParams(location.search);
const statNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const statDelta = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const previewMessages = new Map([
  ['snapshot-changed', 'The roster has changed. Reload the player and generate a new proposal.'],
  ['mod-not-in-live-roster', 'The proposed loadout uses mods the stat calculator cannot verify in the live roster. Compare an equipped-only proposal instead.'],
  ['invalid-loadout', 'The stat calculator could not validate this proposal. Generate a new loadout and try again.'],
  ['preview-unavailable', 'The stat calculator is unavailable. The proposed loadout is still available above.'],
]);
let previewContext;
let previewRequest;
let savedCode;
try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
const allyCode = [params.get('allyCode'), savedCode, '578459869'].find(value => /^[1-9]{9}$/.test(value ?? ''));
element('back').href = `/?allyCode=${allyCode}`;
element('manual-plan').href = `/loadouts?allyCode=${allyCode}`;

async function read(path) {
  const response = await fetch(path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function resetComparison() {
  previewRequest?.abort();
  previewRequest = undefined;
  previewContext = undefined;
  compareButton.disabled = false;
  comparison.hidden = true;
  statStatus.textContent = '';
  statResults.hidden = true;
  statRows.replaceChildren();
  statSource.replaceChildren();
}

function formatStat(value, unit, isDelta = false) {
  const text = (isDelta ? statDelta : statNumber).format(value);
  if (unit === '%' || unit === 'percent') return text + (isDelta ? ' pp' : '%');
  return unit ? `${text} ${unit}` : text;
}

function renderStats({ stats, source, message }) {
  if (!Array.isArray(stats) || !stats.length || stats.some(stat =>
    typeof stat?.name !== 'string' || ![stat.current, stat.proposed, stat.delta].every(Number.isFinite) ||
    (stat.unit != null && typeof stat.unit !== 'string'))) {
    throw new Error('The stat calculator returned an incomplete comparison.');
  }
  statRows.replaceChildren(...stats.map(stat => {
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = stat.name;
    row.append(label);
    row.insertCell().textContent = formatStat(stat.current, stat.unit);
    row.insertCell().textContent = formatStat(stat.proposed, stat.unit);
    row.insertCell().textContent = formatStat(stat.delta, stat.unit, true);
    return row;
  }));
  const provider = typeof source?.provider === 'string' ? source.provider : 'Stat calculator';
  const url = typeof source?.url === 'string' ? URL.parse(source.url, location.href) : null;
  statSource.replaceChildren('Calculated by ');
  if (url && ['http:', 'https:'].includes(url.protocol)) {
    const link = document.createElement('a');
    link.href = url;
    link.textContent = provider;
    statSource.append(link);
  } else {
    statSource.append(provider);
  }
  if (stats.some(stat => stat.unit === '%' || stat.unit === 'percent')) {
    statSource.append(' · Percent-stat changes are shown in percentage points.');
  }
  statStatus.textContent = typeof message === 'string' && message ? message : 'Comparison ready.';
  statResults.hidden = false;
}

compareButton.addEventListener('click', async () => {
  if (!previewContext || previewRequest) return;
  statResults.hidden = true;
  if (previewContext.currentModIds === null) {
    statStatus.textContent = 'The current equipped mods are unavailable in this snapshot. Reload the player and try again.';
    return;
  }
  const request = new AbortController();
  previewRequest = request;
  statStatus.textContent = 'Calculating character sheet stats…';
  compareButton.disabled = true;
  try {
    const response = await fetch('/api/stat-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(previewContext),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
    });
    const data = await response.json().catch(() => null);
    if (previewRequest !== request) return;
    if (response.ok && data?.available === true) {
      renderStats(data);
      return;
    }
    const fallback = previewMessages.get(data?.reason) ??
      previewMessages.get(response.status === 409 ? 'snapshot-changed' : 'preview-unavailable');
    statStatus.textContent = typeof data?.message === 'string' && data.message ? data.message : fallback;
  } catch (error) {
    if (previewRequest !== request) return;
    statStatus.textContent = error.name === 'TimeoutError'
      ? 'The stat calculator took too long. Try again to compare the same proposal.'
      : error.message === 'The stat calculator returned an incomplete comparison.'
        ? error.message : 'Could not reach the stat calculator. Try again to compare the same proposal.';
  } finally {
    if (previewRequest === request) {
      previewRequest = undefined;
      compareButton.disabled = false;
    }
  }
});

try {
  const [player, catalog, builds] = await Promise.all([
    read(`/api/player?allyCode=${allyCode}`), read('/api/mod-definitions'), read('/api/character-builds'),
  ]);
  if (!Array.isArray(player.roster)) throw new Error('Comlink did not include a roster.');
  let inventory = player;
  let inventoryNotice = '';
  try {
    inventory = mergeStoredInventory(player, readInventory(localStorage, allyCode), catalog);
  } catch (error) {
    inventoryNotice = ` · Imported inventory skipped. ${error.message}`;
  }
  if (catalog.version !== builds.version) throw new Error('Comlink catalogs have different game versions. Retry after they refresh.');
  const byId = new Map(builds.characters.map(character => [character.id, character]));
  const objectiveToggle = element('use-evidence-objective');
  const objectiveSource = element('objective-source');
  let imported;
  if (params.get('objective') === 'imported') {
    try {
      const raw = sessionStorage.getItem('swgoh-tracker:build-evidence:v1');
      const key = sessionStorage.getItem('swgoh-tracker:optimizer-context:v1');
      const bundle = normalizeEvidenceBundle(JSON.parse(raw));
      const record = bundle.records.find(record => record.unitId === params.get('unit') && evidenceRecordKey(record) === key);
      if (!record) throw new Error('The selected profile is unavailable in this tab.');
      imported = { record, build: evidenceObjective(record, catalog), provider: bundle.source.provider };
      objectiveToggle.checked = true;
    } catch (error) {
      objectiveSource.textContent = `Imported objective unavailable. ${error.message}`;
    }
  }
  const name = id => id === null ? 'Unequipped inventory' : byId.get(id?.split(':')[0])?.name ?? id ?? 'Unavailable';
  const unequipped = inventory.unequippedMods ?? [];
  const startingPool = unequipped.length ? [...player.roster, { id: null, equippedMods: unequipped }] : player.roster;
  const eligible = (player.roster ?? []).flatMap(unit => {
    const character = byId.get(unit.id?.split(':')[0]);
    const build = character?.profiles.findLast(profile => profile.minimumGearTier <= unit.gear);
    return character && (build || character.id === imported?.record.unitId) && unit.level >= 50
      ? [{ unit, build, name: character.name }] : [];
  }).sort((first, second) => first.name.localeCompare(second.name));
  const describe = entry => entry
    ? `${entry.mod.definitionId} · ${entry.definition.rarity} dots · Level ${entry.mod.level ?? 'unavailable'}`
    : 'Empty or unavailable';
  status.textContent = `${player.name ?? allyCode} · ${player.mods ?? 'Unknown number of'} equipped mods · ${unequipped.length} imported unequipped · Comlink game data ${catalog.version}${catalog.stale || builds.stale ? ' · Cached definitions' : ''}${inventoryNotice}`;
  if (!eligible.length) throw new Error('No eligible characters with game build recommendations are available.');
  dropdown.replaceChildren(...eligible.map((entry, index) => new Option(entry.name, index)));
  const requested = eligible.findIndex(entry => entry.unit.id.split(':')[0] === params.get('unit'));
  if (requested >= 0) dropdown.value = requested;
  function updateObjective() {
    const entry = eligible[Number(dropdown.value)];
    const matching = imported && entry?.unit.id.split(':')[0] === imported.record.unitId;
    element('objective-control').hidden = !matching;
    if (!imported) return;
    objectiveSource.textContent = matching && objectiveToggle.checked
      ? `${imported.record.label} · ${imported.provider} · ${imported.record.cohort.label} · ${imported.record.sampleSize} in sample · observed ${new Date(imported.record.observedAt).toLocaleDateString()}`
      : 'Using the in-game build for the selected character.';
  }
  updateObjective();
  form.hidden = false;

  form.addEventListener('submit', event => {
    event.preventDefault();
    resetComparison();
    plan.hidden = true;
    const { unit, build: gameBuild } = eligible[Number(dropdown.value)];
    const build = !element('objective-control').hidden && objectiveToggle.checked ? imported.build : gameBuild;
    if (!build) {
      element('summary').textContent = 'This character has no in-game build. Turn on the imported objective to generate a proposal.';
      element('moves').replaceChildren();
      element('donors').textContent = '';
      plan.hidden = false;
      return;
    }
    const result = recommendMods({
      target: unit, roster: startingPool, catalog, build, protectOwners: element('protect').checked,
    });
    if (!result) {
      element('summary').textContent = 'The available equipped mods cannot fill all six slots for this character with the current settings.';
      element('moves').replaceChildren();
      element('donors').textContent = '';
    } else {
      const { currentScore, score } = result;
      element('summary').textContent = `Current → proposed: recommended set pieces ${currentScore.recommendedSetPieces} → ${score.recommendedSetPieces}/6 · primary matches ${currentScore.recommendedPrimaries} → ${score.recommendedPrimaries}/6 · secondary priority points ${currentScore.secondaryPriorityPoints} → ${score.secondaryPriorityPoints}`;
      const donors = new Map();
      element('moves').replaceChildren(...result.slots.map(({ slot, current, proposed }) => {
        const row = document.createElement('tr');
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.append(modSlotBadge(slot));
        row.append(heading);
        const changed = current?.mod.id !== proposed.mod.id;
        row.insertCell().textContent = describe(current);
        row.insertCell().textContent = changed ? describe(proposed) : 'Keep current mod';
        row.insertCell().textContent = name(proposed.owner);
        if (proposed.owner !== null && proposed.owner !== unit.id) donors.set(proposed.owner, (donors.get(proposed.owner) ?? 0) + 1);
        return row;
      }));
      element('donors').textContent = donors.size
        ? `Slots left open on donors · ${[...donors].map(([id, count]) => `${name(id)} (${count})`).join(', ')}`
        : 'This plan takes no mods from other characters.';
      const currentModIds = unit.equippedMods?.map(mod => mod?.id);
      previewContext = {
        allyCode, unitId: unit.id,
        currentModIds: currentModIds?.every(id => typeof id === 'string' && id) ? currentModIds : null,
        proposedModIds: result.slots.map(({ proposed }) => proposed.mod.id),
      };
      comparison.hidden = false;
    }
    plan.hidden = false;
  });
  form.addEventListener('change', () => {
    updateObjective();
    resetComparison();
    plan.hidden = true;
  });
} catch (error) {
  status.textContent = error.message;
}
