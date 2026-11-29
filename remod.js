import { recommendMods } from './optimize.js';
import { buildMoveChecklist } from './move-checklist.js';
import { mergeStoredInventory, readInventory } from './inventory-data.js';
import { savePlan } from './plans.js';

const shapeNames = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const shapeName = slot => shapeNames[slot - 2] ?? `Slot ${slot}`;

export async function planRoster({ roster, catalog, targets, unequippedMods = [], lockedUnits = [], reuseDisplaced = false, onProgress }) {
  const definitions = new Map(catalog.definitions.map(definition => [definition.id, definition]));
  const setIds = new Set(catalog.sets.map(set => set.id));
  const idCounts = new Map();
  const startingPool = unequippedMods.length ? [...roster, { id: null, equippedMods: unequippedMods }] : roster;
  for (const owner of startingPool) {
    for (const mod of owner.equippedMods ?? []) {
      idCounts.set(mod.id, (idCounts.get(mod.id) ?? 0) + 1);
    }
  }
  const original = new Map();
  const originalByUnit = new Map();
  let excludedEntries = 0;
  const locked = new Set(lockedUnits);
  const inventory = startingPool.flatMap(owner => {
    const mods = owner.equippedMods ?? [];
    const equippedMods = mods.filter(mod => {
      const definition = definitions.get(mod.definitionId);
      if ((owner.id !== null && !owner.id) || typeof mod.id !== 'string' || !mod.id || idCounts.get(mod.id) !== 1 ||
        !shapeNames[definition?.slot - 2] || !setIds.has(definition.setId)) return false;
      const entry = { modId: mod.id, definitionId: mod.definitionId, originalOwnerId: owner.id, slot: definition.slot };
      original.set(mod.id, entry);
      return true;
    });
    originalByUnit.set(owner.id, new Map(equippedMods.map(mod => [definitions.get(mod.definitionId).slot, mod.id])));
    excludedEntries += mods.length - equippedMods.length;
    return equippedMods.length && !locked.has(owner.id) ? [{ ...owner, equippedMods }] : [];
  });
  const finalized = new Set();
  const allocated = new Set();
  const assignments = [];
  const skipped = [];
  for (const [index, { unit, build, name }] of targets.entries()) {
    const priority = index + 1;
    if (onProgress) await onProgress(priority, targets.length, name);
    if (locked.has(unit.id)) {
      skipped.push({ unitId: unit.id, name, priority, reason: 'Character is locked.' });
      continue;
    }
    const candidates = inventory
      .filter(owner => reuseDisplaced || !finalized.has(owner.id))
      .map(owner => ({ ...owner, equippedMods: owner.equippedMods.filter(mod => !allocated.has(mod.id)) }));
    const found = recommendMods({ target: unit, roster: candidates, catalog, build });
    if (!found) {
      skipped.push({ unitId: unit.id, name, priority, reason: 'Remaining eligible mods do not fill all six slots.' });
      continue;
    }
    const slots = found.slots.map(({ slot, proposed }) => {
      const { mod, definition } = proposed;
      const speed = [mod.primary, ...(mod.secondaries ?? [])].find(stat => stat?.statId === 5)?.value;
      return {
        ...original.get(mod.id),
        slot,
        previousModId: originalByUnit.get(unit.id)?.get(slot) ?? null,
        setId: definition.setId,
        rarity: definition.rarity,
        level: mod.level ?? null,
        speed: speed != null && Number.isFinite(Number(speed)) ? Number(speed) / 10000 : null,
      };
    });
    if (new Set(slots.map(slot => slot.modId)).size !== 6 || slots.some(slot => allocated.has(slot.modId))) {
      throw new Error('The proposed roster contained conflicting mod assignments.');
    }
    for (const slot of slots) allocated.add(slot.modId);
    finalized.add(unit.id);
    assignments.push({ unitId: unit.id, name, priority, score: found.score, slots });
  }
  const byDonor = new Map();
  for (const { slots } of assignments) {
    for (const slot of slots) {
      const owner = slot.originalOwnerId;
      if (owner === null || finalized.has(owner)) continue;
      if (!byDonor.has(owner)) byDonor.set(owner, []);
      byDonor.get(owner).push({ slot: slot.slot, modId: slot.modId });
    }
  }
  const vacancies = [...byDonor].map(([ownerId, slots]) => ({
    ownerId, slots: slots.sort((first, second) => first.slot - second.slot),
  }));
  const displaced = [...original.values()].filter(mod => finalized.has(mod.originalOwnerId) && !allocated.has(mod.modId));
  return { assignments, skipped, displaced, vacancies, excludedEntries,
    availableMods: inventory.reduce((count, owner) => count + owner.equippedMods.length, 0) };
}

async function read(path) {
  const response = await fetch(path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status}).`);
  return data;
}

function replaceList(list, items, emptyText) {
  list.replaceChildren(...(items.length ? items : [emptyText]).map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}

function download(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function assignmentCard(assignment, ownerName, setName) {
  const detail = document.createElement('details');
  detail.className = 'build-profile';
  const summary = document.createElement('summary');
  const changed = assignment.slots.filter(slot => slot.modId !== slot.previousModId).length;
  summary.textContent = `${assignment.priority}. ${assignment.name} · ${changed} of 6 slots changed`;
  const score = document.createElement('p');
  const { recommendedSetPieces, recommendedPrimaries, secondaryPriorityPoints } = assignment.score;
  score.textContent = `Recommended set pieces ${recommendedSetPieces}/6 · primary matches ${recommendedPrimaries}/6 · secondary priority points ${secondaryPriorityPoints}`;
  const changes = document.createElement('ul');
  replaceList(changes, assignment.slots.map(slot => {
    const action = slot.modId === slot.previousModId ? 'Keep current' : `Move from ${ownerName(slot.originalOwnerId)}`;
    return [
      shapeName(slot.slot), action, setName(slot.setId), `${slot.rarity} dots`,
      `Level ${slot.level ?? 'unavailable'}`, slot.speed != null ? `Speed +${slot.speed}` : null,
      `Definition ${slot.definitionId}`,
    ].filter(Boolean).join(' · ');
  }));
  detail.append(summary, score, changes);
  return detail;
}

async function initialize() {
  const element = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let savedCode;
  try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
  const validCode = value => /^[1-9]{9}$/.test(value ?? '');
  const allyCode = [params.get('allyCode'), savedCode, '578459869'].find(validCode);
  const status = element('status');
  const input = element('ally-code');
  const run = element('run');
  const options = element('options');
  const custom = element('custom');
  const reuseDisplaced = element('reuse-displaced');
  const candidates = element('candidates');
  const add = element('add');
  const generate = element('generate');
  const list = element('priority-list');
  const progress = element('progress');
  const progressLabel = element('progress-label');
  const results = element('results');
  const exportButton = element('export');
  const saveButton = element('save-roster-plan');
  const runner = element('open-move-runner');
  const priority = [];
  let proposal;

  input.value = allyCode;
  element('back').href = `/?allyCode=${allyCode}`;
  element('manual-plan').href = `/loadouts?allyCode=${allyCode}`;
  element('manage-inventory').href = `/inventory?allyCode=${allyCode}`;
  element('lookup').addEventListener('submit', event => {
    event.preventDefault();
    const code = input.value.replace(/[\s-]/g, '');
    if (!validCode(code)) {
      status.textContent = 'Enter nine digits from 1 to 9.';
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('allyCode', code);
    if (url.href === location.href) location.reload();
    else location.assign(url);
  });

  const [liveSnapshot, catalog, builds] = await Promise.all([
    read(`/api/player?allyCode=${allyCode}`),
    read('/api/mod-definitions'),
    read('/api/character-builds'),
  ]);
  let snapshot = liveSnapshot;
  let inventoryNotice;
  try {
    const saved = readInventory(localStorage, allyCode);
    if (saved?.unequippedMods?.length) snapshot = mergeStoredInventory(liveSnapshot, saved, catalog);
  } catch (error) {
    inventoryNotice = `Imported inventory skipped. ${error.message}`;
  }
  if (!Array.isArray(snapshot.roster)) throw new Error('Comlink did not return a roster.');
  if (catalog.version !== builds.version) throw new Error('Comlink catalogs have different game versions. Retry after they refresh.');
  try { localStorage.setItem('swgoh-tracker:ally-code', allyCode); } catch {}
  const baseId = id => id?.split(':')[0];
  const byId = new Map(builds.characters.map(character => [character.id, character]));
  const ownerName = id => id === null ? 'Unequipped inventory' : byId.get(baseId(id))?.name ?? baseId(id) ?? 'Unknown unit';
  const namesBySet = new Map(builds.sets.map(set => [set.id, set.label]));
  const setName = id => namesBySet.get(id) ?? `Set ${id}`;
  const eligible = [];
  const ineligible = [];
  for (const unit of snapshot.roster) {
    const character = byId.get(baseId(unit.id));
    if (!character) continue;
    const build = character.profiles.findLast(profile => profile.minimumGearTier <= unit.gear);
    const reason = !(unit.level >= 50) ? 'Level 50 required.' : !build ? 'No in-game recommendation for this gear tier.' : null;
    if (reason) ineligible.push({ unitId: unit.id, name: character.name, reason });
    else eligible.push({ unit, build, name: character.name });
  }
  const byName = eligible.slice().sort((first, second) => first.name.localeCompare(second.name));
  const lineup = (params.get('units') ?? '').split(',').slice(0, 5);
  const eligibleByBaseId = new Map(eligible.map(entry => [baseId(entry.unit.id), entry]));
  for (const id of new Set(lineup)) {
    const entry = eligibleByBaseId.get(id);
    if (entry) priority.push(entry);
  }
  if (priority.length) custom.checked = true;
  const locks = element('locked-units');
  const lockChoices = snapshot.roster.flatMap(unit => {
    const character = byId.get(baseId(unit.id));
    return character && (unit.equippedMods?.length || eligible.some(item => item.unit === unit))
      ? [{ unit, name: character.name }] : [];
  }).sort((first, second) => first.name.localeCompare(second.name));
  locks.replaceChildren(...lockChoices.map(({ unit, name }) => new Option(name, unit.id)));
  eligible.sort((first, second) => {
    const { unit: left } = first;
    const { unit: right } = second;
    return (right.relic ?? 0) - (left.relic ?? 0) || (right.gear ?? 0) - (left.gear ?? 0) ||
      (right.stars ?? 0) - (left.stars ?? 0) || right.level - left.level ||
      first.name.localeCompare(second.name) || left.id.localeCompare(right.id);
  });
  const observed = snapshot.roster.reduce((count, unit) => count + (unit.equippedMods?.length ?? 0), 0);
  const unobserved = snapshot.roster.filter(unit => !Array.isArray(unit.equippedMods)).length;
  status.textContent = [
    `${snapshot.name ?? allyCode} · ${eligible.length} eligible characters · ${observed} equipped mods observed.`,
    snapshot.unequippedMods?.length
      ? `${snapshot.unequippedMods.length} imported unequipped mods · captured ${new Date(snapshot.inventoryImport.capturedAt).toLocaleString()}.`
      : '',
    inventoryNotice,
    unobserved ? `${unobserved} units lack equipped mod data.` : '',
    catalog.stale || builds.stale ? 'Using cached Comlink metadata.' : '',
  ].filter(Boolean).join(' ');
  if (!eligible.length) throw new Error('This roster has no level-50 characters with applicable in-game recommendations.');

  function renderOrder() {
    if (proposal) {
      proposal = undefined;
      runner.hidden = true;
      element('saved-plan-status').textContent = '';
      progressLabel.textContent = '';
      results.hidden = true;
    }
    const isCustom = custom.checked;
    element('auto-order').hidden = isCustom;
    element('custom-order').hidden = !isCustom;
    const selected = new Set(priority);
    const available = byName.filter(entry => !selected.has(entry));
    candidates.replaceChildren(...available.map(entry => new Option(entry.name, entry.unit.id)));
    candidates.disabled = add.disabled = available.length === 0;
    list.replaceChildren(...priority.map((entry, index) => {
      const row = document.createElement('li');
      row.append(entry.name, ' ');
      const actions = [
        ['Up', index === 0, () => swapPriority(index, index - 1)],
        ['Down', index === priority.length - 1, () => swapPriority(index, index + 1)],
        ['Remove', false, () => priority.splice(index, 1)],
      ];
      for (const [label, disabled, action] of actions) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('aria-label', `${label} · ${entry.name}`);
        button.disabled = disabled;
        button.addEventListener('click', () => {
          action();
          renderOrder();
        });
        row.append(button, ' ');
      }
      return row;
    }));
    element('priority-count').textContent = priority.length
      ? `${priority.length} selected. The first character has highest priority.`
      : 'Add the characters you want to remod.';
    generate.disabled = isCustom && !priority.length;
  }

  function swapPriority(from, to) {
    [priority[from], priority[to]] = [priority[to], priority[from]];
  }

  for (const radio of [custom, element('automatic')]) radio.addEventListener('change', renderOrder);
  reuseDisplaced.addEventListener('change', renderOrder);
  locks.addEventListener('change', renderOrder);
  add.addEventListener('click', () => {
    const entry = byName.find(candidate => candidate.unit.id === candidates.value);
    if (!entry || priority.includes(entry)) return;
    priority.push(entry);
    renderOrder();
  });
  exportButton.addEventListener('click', () => {
    if (proposal) download(proposal, `swgoh-${allyCode}-roster-remod.json`);
  });
  saveButton.addEventListener('click', () => {
    if (!proposal) return;
    try {
      const saved = savePlan(localStorage, proposal, element('roster-plan-name').value, catalog);
      element('saved-plan-status').textContent = `Saved “${saved.name}” on this browser.`;
      runner.href = `/move-runner?${new URLSearchParams({ planId: saved.id, allyCode })}`;
      runner.hidden = !proposal.checklist;
      saveButton.disabled = true;
    } catch (error) {
      element('saved-plan-status').textContent = error.message;
    }
  });
  element('roster-plan-name').addEventListener('input', () => { saveButton.disabled = !proposal; });

  run.addEventListener('submit', async event => {
    event.preventDefault();
    const targets = custom.checked ? priority.slice() : eligible;
    if (!targets.length || options.disabled) return;
    const mode = custom.checked ? 'custom' : 'automatic';
    const includeReleasedMods = reuseDisplaced.checked;
    const lockedUnits = [...locks.selectedOptions].map(option => option.value);
    options.disabled = true;
    runner.hidden = true;
    element('saved-plan-status').textContent = '';
    saveButton.disabled = false;
    results.hidden = true;
    progress.hidden = false;
    progress.value = 0;
    progress.max = targets.length;
    progressLabel.textContent = 'Evaluating character assignments…';
    try {
      const outcome = await planRoster({
        roster: snapshot.roster,
        catalog,
        targets,
        unequippedMods: snapshot.unequippedMods,
        lockedUnits,
        reuseDisplaced: includeReleasedMods,
        async onProgress(index, count, name) {
          if (index !== 1 && index % 5 !== 0) return;
          progress.value = index - 1;
          progressLabel.textContent = `Evaluating ${index} of ${count} · ${name}`;
          await new Promise(resolve => setTimeout(resolve, 0));
        },
      });
      const skipped = mode === 'automatic' ? [...outcome.skipped, ...ineligible] : outcome.skipped;
      let checklist = null;
      let checklistError = '';
      try {
        checklist = buildMoveChecklist({
          roster: snapshot.roster, catalog, assignments: outcome.assignments,
          unequippedMods: snapshot.unequippedMods, lockedUnits,
        });
      } catch (error) {
        checklistError = error.message;
      }
      proposal = {
        schemaVersion: 1,
        kind: 'swgoh-tracker-roster-remod',
        generatedAt: new Date().toISOString(),
        method: 'priority-ordered',
        inventoryScope: snapshot.inventoryScope,
        lockedUnits,
        mode,
        reuseDisplaced: includeReleasedMods,
        catalogVersion: catalog.version,
        priority: targets.map(({ unit }) => unit.id),
        ...outcome,
        skipped,
        checklist,
        originalSnapshot: snapshot,
      };
      element('summary').textContent = [
        `${outcome.assignments.length} characters assigned · ${skipped.length} skipped · ${outcome.availableMods} mods in the starting pool.`,
        includeReleasedMods
          ? 'Unused mods were reusable. Stage moves manually so occupied slots can be cleared in game.'
          : 'Unused original mods were reserved with earlier characters.',
        outcome.excludedEntries ? `${outcome.excludedEntries} entries excluded because their identity or definition is unavailable.` : '',
      ].filter(Boolean).join(' ');
      const steps = list => list.map(step => {
        const speed = [step.primary, ...(step.secondaries ?? [])].find(stat => stat?.statId === 5)?.value;
        return [
          `${ownerName(step.fromUnitId)} → ${ownerName(step.toUnitId)}`,
          shapeName(step.slot), setName(step.setId),
          `${step.rarity} dots`, step.level != null ? `Level ${step.level}` : '',
          /^\d+$/.test(speed ?? '') ? `+${Number(speed) / 10000} Speed` : '', `Mod ${step.modId}`,
        ].filter(Boolean).join(' · ');
      });
      element('checklist-status').textContent = checklist
        ? `${checklist.applyChecklist.length} moves · ${checklist.extraInventorySlots} additional inventory slots at peak to apply · ${checklist.restoreExtraInventorySlots} to restore.`
        : `Checklist unavailable. ${checklistError}`;
      replaceList(element('apply-steps'), checklist ? steps(checklist.applyChecklist) : [], 'No apply steps available.');
      replaceList(element('restore-steps'), checklist ? steps(checklist.restoreChecklist) : [], 'No restore steps available.');
      const { assignments, vacancies, displaced } = outcome;
      element('assignments').replaceChildren(...assignments.map(assignment => assignmentCard(assignment, ownerName, setName)));
      element('vacancy-title').textContent = `Donor vacancies (${vacancies.reduce((count, donor) => count + donor.slots.length, 0)})`;
      replaceList(element('vacancies'), vacancies.map(donor =>
        `${ownerName(donor.ownerId)} · ${donor.slots.map(slot => shapeName(slot.slot)).join(', ')}`), 'No donor slots left empty.');
      element('displaced-title').textContent = `Displaced mods (${displaced.length})`;
      replaceList(element('displaced'), displaced.map(mod =>
        `${ownerName(mod.originalOwnerId)} · ${shapeName(mod.slot)} · Definition ${mod.definitionId}`), 'No unused original mods displaced.');
      element('skipped-title').textContent = `Skipped characters (${skipped.length})`;
      replaceList(element('skipped'), skipped.map(unit => `${unit.name} · ${unit.reason}`), 'Every selected character received a plan.');
      progressLabel.textContent = 'Remod proposal ready.';
      results.hidden = false;
    } catch (error) {
      progressLabel.textContent = error.message;
    } finally {
      progress.hidden = true;
      options.disabled = false;
    }
  });
  renderOrder();
  run.hidden = false;
}

if (typeof document !== 'undefined') {
  initialize().catch(error => { document.getElementById('status').textContent = error.message; });
}
