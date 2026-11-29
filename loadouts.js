const slotNames = [null, null, 'Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const setNames = [null, 'Health', 'Offense', 'Defense', 'Speed', 'Critical Chance', 'Critical Damage', 'Potency', 'Tenacity'];
const flatStats = { 1: 'Health', 5: 'Speed', 28: 'Protection', 41: 'Offense', 42: 'Defense' };
const percentStats = {
  16: 'Critical Damage', 17: 'Potency', 18: 'Tenacity', 48: 'Offense', 49: 'Defense',
  52: 'Accuracy', 53: 'Critical Chance', 54: 'Critical Avoidance', 55: 'Health', 56: 'Protection',
};
const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export class LoadoutPlan {
  constructor(roster, catalog) {
    const definitions = new Map(catalog.definitions.map(definition => [definition.id, definition]));
    const instances = new Map();
    for (const unit of roster) {
      for (const mod of unit.equippedMods ?? []) {
        instances.set(mod.id, (instances.get(mod.id) ?? 0) + 1);
      }
    }
    this.units = new Map();
    this.original = new Map();
    this.assignments = new Map();
    this.locks = new Set();
    this.moves = [];
    this.skipped = 0;
    for (const unit of roster) {
      if (unit.level < 50 || unit.combatType === 2) continue;
      if (unit.combatType !== 1 && !unit.equippedMods?.length) continue;
      const slots = new Map();
      const complete = unit.id && Array.isArray(unit.equippedMods) && unit.equippedMods.every(mod => {
        const definition = definitions.get(mod.definitionId);
        if (!mod.id || instances.get(mod.id) !== 1 || !slotNames[definition?.slot] ||
          slots.has(definition.slot) || !Number.isInteger(definition.rarity)) return false;
        slots.set(definition.slot, { ...mod, slot: definition.slot, rarity: definition.rarity, setId: definition.setId });
        return true;
      });
      if (!complete) {
        this.skipped++;
        continue;
      }
      this.units.set(unit.id, unit);
      this.original.set(unit.id, slots);
      this.assignments.set(unit.id, new Map(slots));
    }
  }

  modAt(owner, slot) {
    return this.assignments.get(owner)?.get(slot) ?? null;
  }

  preview(from, to, slot) {
    const donor = this.units.get(from);
    const recipient = this.units.get(to);
    if (!donor || !recipient || from === to) throw new Error('Choose two different characters.');
    if (this.locks.has(from) || this.locks.has(to)) throw new Error('Unlock both characters to plan this move.');
    const incoming = this.modAt(from, slot);
    const outgoing = this.modAt(to, slot);
    if (!incoming) throw new Error('The selected donor slot is empty.');
    if (incoming.rarity >= 6 && !(recipient.gear >= 12)) {
      throw new Error('The recipient needs Gear XII or higher for a six-dot mod.');
    }
    if (outgoing?.rarity >= 6 && !(donor.gear >= 12)) {
      throw new Error('The donor needs Gear XII or higher to receive the six-dot mod in this swap.');
    }
    return { from, to, slot, incoming, outgoing };
  }

  queue(from, to, slot) {
    const move = this.preview(from, to, slot);
    this.assignments.get(to).set(slot, move.incoming);
    if (move.outgoing) this.assignments.get(from).set(slot, move.outgoing);
    else this.assignments.get(from).delete(slot);
    this.moves.push(move);
    return move;
  }

  undo() {
    const move = this.moves.pop();
    if (!move) return;
    this.assignments.get(move.from).set(move.slot, move.incoming);
    if (move.outgoing) this.assignments.get(move.to).set(move.slot, move.outgoing);
    else this.assignments.get(move.to).delete(move.slot);
  }

  replay(moves) {
    const checkpoint = this.moves.length;
    try {
      for (const move of moves) {
        const { incoming, outgoing } = this.preview(move.from, move.to, move.slot);
        if (incoming.id !== move.incoming?.id || outgoing?.id !== move.outgoing?.id) {
          throw new Error('The equipped mods changed since this plan was saved.');
        }
        this.queue(move.from, move.to, move.slot);
      }
    } catch (error) {
      while (this.moves.length > checkpoint) this.undo();
      throw error;
    }
  }
}

function statLabel(stat) {
  const value = Number(stat?.value);
  if (stat?.value == null || !Number.isFinite(value)) return null;
  const { statId } = stat;
  if (flatStats[statId]) return `${flatStats[statId]} +${numbers.format(value / 10000)}`;
  if (percentStats[statId]) return `${percentStats[statId]} +${numbers.format(value / 100)}%`;
  return `Stat ${statId} · raw ${stat.value}`;
}

function modLabel(mod) {
  if (!mod) return 'Empty';
  const set = setNames[mod.setId] ?? `Set ${mod.setId ?? '?'}`;
  const primary = statLabel(mod.primary);
  const secondaries = mod.secondaries?.map(statLabel).filter(Boolean);
  return [
    set,
    `${mod.rarity} dots · Lv ${mod.level ?? '?'}`,
    primary && `Primary ${primary}`,
    secondaries?.length ? secondaries.join(', ') : null,
  ].filter(Boolean).join(' · ');
}

function checklist(moves, units) {
  return moves.flatMap(({ from, to, slot, incoming, outgoing }) => {
    const shape = slotNames[slot];
    const donor = unitLabel(units.get(from));
    const recipient = unitLabel(units.get(to));
    const steps = [];
    if (outgoing) steps.push(`Unequip ${shape} from ${recipient} temporarily · ${modLabel(outgoing)}`);
    steps.push(`Move ${shape} from ${donor} to ${recipient} · ${modLabel(incoming)}`);
    if (outgoing) steps.push(`Equip the held ${shape} on ${donor} · ${modLabel(outgoing)}`);
    return steps;
  });
}

function reverseMoves(moves) {
  return moves.slice().reverse().map(move => ({ ...move, from: move.to, to: move.from }));
}

function makeExport(plan, snapshot, catalog, name) {
  const affected = new Set(plan.moves.flatMap(move => [move.from, move.to]));
  return {
    schemaVersion: 1,
    kind: 'swgoh-tracker-loadout-plan',
    name,
    savedAt: new Date().toISOString(),
    allyCode: snapshot.allyCode,
    inventoryScope: snapshot.inventoryScope,
    snapshotFetchedAt: snapshot.fetchedAt,
    source: snapshot.source,
    catalogVersion: catalog.version,
    lockedUnits: [...plan.locks],
    originalLoadouts: Array.from(affected, unitId => ({
      unitId,
      name: unitLabel(plan.units.get(unitId)),
      mods: [...plan.original.get(unitId).values()].sort((left, right) => left.slot - right.slot),
    })),
    moves: plan.moves.slice(),
    applyChecklist: checklist(plan.moves, plan.units),
    restoreChecklist: checklist(reverseMoves(plan.moves), plan.units),
  };
}

function download(plan) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `swgoh-${plan.allyCode}-${plan.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'loadout'}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getJson(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function unitLabel(unit) {
  return unit.name || unit.id.split(':')[0];
}

function setOptions(select, values, placeholder, current = '') {
  select.replaceChildren(new Option(placeholder, ''));
  for (const [id, label] of values) select.add(new Option(label, id));
  if (Array.from(select.options).some(option => option.value === String(current))) select.value = current;
}

function renderList(element, items) {
  element.replaceChildren(...items.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function initialize() {
  const elements = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
  const { donor, target, slot, status, preview, checklist: checklistElement, workspace, saved, restore, undo, reset } = elements;
  const selectedCode = new URL(location.href).searchParams.get('allyCode') || readStorage('swgoh-tracker:ally-code');
  const clean = value => value.replace(/[\s-]/g, '');
  const validCode = value => /^[1-9]{9}$/.test(value);
  const allyCode = selectedCode && validCode(clean(selectedCode)) ? clean(selectedCode) : '578459869';
  elements['ally-code'].value = allyCode;
  elements.back.href = `/?allyCode=${allyCode}`;
  elements['load-player'].addEventListener('submit', event => {
    event.preventDefault();
    const code = clean(elements['ally-code'].value);
    if (!validCode(code)) {
      status.textContent = 'Enter nine digits from 1 to 9.';
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('allyCode', code);
    if (url.href === location.href) location.reload();
    else location.assign(url);
  });

  status.textContent = 'Loading player and mod definitions…';
  const [snapshot, catalog, characterCatalog] = await Promise.all([
    getJson(`/api/player?allyCode=${allyCode}`),
    getJson('/api/mod-definitions'),
    getJson('/api/character-builds').catch(() => null),
  ]);
  if (!Array.isArray(snapshot.roster)) throw new Error('Comlink did not return a roster.');
  try { localStorage.setItem('swgoh-tracker:ally-code', allyCode); } catch {}
  const characters = new Map((characterCatalog?.characters ?? []).map(unit => [unit.id, unit]));
  const roster = snapshot.roster.map(unit => {
    const character = characters.get(unit.id?.split(':')[0]);
    return character ? { ...unit, combatType: 1, name: character.name } : unit;
  });
  let plan = new LoadoutPlan(roster, catalog);
  if (plan.units.size < 2) throw new Error('This snapshot has fewer than two characters with usable mod slots.');
  const storageKey = `swgoh-tracker:loadouts:${allyCode}`;
  let savedPlans = [];
  try {
    const collection = JSON.parse(readStorage(storageKey) ?? '[]');
    if (Array.isArray(collection)) savedPlans = collection.filter(item => item?.kind === 'swgoh-tracker-loadout-plan' &&
      item.allyCode === allyCode && typeof item.name === 'string' && Array.isArray(item.moves));
  } catch {
    status.textContent = 'Saved plans on this device could not be read.';
  }

  const unitOptions = [...plan.units.values()].sort((left, right) => unitLabel(left).localeCompare(unitLabel(right)))
    .map(unit => [unit.id, unitLabel(unit)]);
  setOptions(donor, unitOptions, 'Choose donor');
  setOptions(target, unitOptions, 'Choose recipient');

  function updateSaved(selected = '') {
    setOptions(saved, savedPlans.map((item, index) => [index, item.name]), 'Choose saved plan', selected);
    elements['open-saved'].disabled = !saved.value;
    elements['export-saved'].disabled = !saved.value;
  }

  function renderSlots(element, owner) {
    const slots = owner
      ? slotNames.slice(2).map((name, index) => `${name} · ${modLabel(plan.modAt(owner, index + 2))}`)
      : [];
    renderList(element, slots);
  }

  function render() {
    elements['donor-lock'].disabled = !donor.value;
    elements['target-lock'].disabled = !target.value;
    elements['donor-lock'].checked = plan.locks.has(donor.value);
    elements['target-lock'].checked = plan.locks.has(target.value);
    const mods = [...(plan.assignments.get(donor.value)?.values() ?? [])].sort((left, right) => left.slot - right.slot);
    setOptions(slot, mods.map(mod => [mod.slot, `${slotNames[mod.slot]} · ${modLabel(mod)}`]), 'Choose donor mod', slot.value);
    elements['add-move'].disabled = true;
    preview.textContent = donor.value && !mods.length ? 'This donor has no mods in the preview.' : 'Choose a donor, recipient and mod.';
    if (donor.value && target.value && slot.value) {
      try {
        const move = plan.preview(donor.value, target.value, Number(slot.value));
        preview.textContent = move.outgoing
          ? `Swap ${slotNames[move.slot]} mods. The donor will receive ${modLabel(move.outgoing)}.`
          : `Fill the empty ${slotNames[move.slot]} slot. The donor’s slot will be empty.`;
        elements['add-move'].disabled = false;
      } catch (error) {
        preview.textContent = error.message;
      }
    }
    renderSlots(elements['donor-slots'], donor.value);
    renderSlots(elements['target-slots'], target.value);
    elements['move-count'].textContent = plan.moves.length === 1 ? '1 planned move' : `${plan.moves.length} planned moves`;
    renderList(checklistElement, checklist(plan.moves, plan.units));
    renderList(elements['restore-steps'], checklist(reverseMoves(plan.moves), plan.units));
    const empty = plan.moves.length === 0;
    restore.hidden = empty;
    undo.disabled = reset.disabled = elements.save.disabled = elements.export.disabled = empty;
  }

  for (const select of [donor, target, slot]) select.addEventListener('change', render);
  for (const [checkbox, select] of [[elements['donor-lock'], donor], [elements['target-lock'], target]]) {
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) plan.locks.add(select.value);
      else plan.locks.delete(select.value);
      render();
    });
  }
  elements.move.addEventListener('submit', event => {
    event.preventDefault();
    try {
      plan.queue(donor.value, target.value, Number(slot.value));
      render();
    } catch (error) {
      preview.textContent = error.message;
    }
  });
  undo.addEventListener('click', () => {
    plan.undo();
    render();
  });
  reset.addEventListener('click', () => {
    while (plan.moves.length) plan.undo();
    render();
  });
  elements['save-plan'].addEventListener('submit', event => {
    event.preventDefault();
    const name = elements['plan-name'].value.trim();
    if (!name || !plan.moves.length) return;
    if (savedPlans.some(item => item.name === name)) {
      status.textContent = 'A saved plan already has that name. Enter a different name to keep both versions.';
      return;
    }
    const index = savedPlans.length;
    const updated = [...savedPlans, makeExport(plan, snapshot, catalog, name)];
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
      savedPlans = updated;
      updateSaved(index);
      status.textContent = `Saved ${name} on this device.`;
    } catch {
      status.textContent = 'Device storage is unavailable. Export JSON to keep a copy.';
    }
  });
  elements.export.addEventListener('click', () => {
    if (plan.moves.length) download(makeExport(plan, snapshot, catalog, elements['plan-name'].value.trim() || 'Loadout plan'));
  });
  saved.addEventListener('change', () => updateSaved(saved.value));
  elements['export-saved'].addEventListener('click', () => {
    if (saved.value) download(savedPlans[Number(saved.value)]);
  });
  elements['open-saved'].addEventListener('click', () => {
    const item = savedPlans[Number(saved.value)];
    if (!item || !saved.value) return;
    try {
      const next = new LoadoutPlan(roster, catalog);
      next.replay(item.moves);
      next.locks = new Set(item.lockedUnits ?? []);
      plan = next;
      elements['plan-name'].value = item.name;
      status.textContent = `Opened ${item.name} against the current snapshot.`;
      render();
    } catch (error) {
      status.textContent = `${error.message} Export the saved plan to view its original loadouts and restore checklist.`;
    }
  });
  updateSaved();
  render();
  workspace.hidden = false;
  const captured = snapshot.fetchedAt ? new Date(snapshot.fetchedAt).toLocaleString() : 'time unavailable';
  const caveats = [
    catalog.stale ? 'Using last available mod definitions.' : '',
    plan.skipped ? `Excluded ${plan.skipped} characters with incomplete mod data.` : '',
    !characters.size && !roster.some(unit => unit.combatType === 1)
      ? 'Only characters observed with mods can be selected.' : '',
  ].filter(Boolean);
  status.textContent = [`${snapshot.name || allyCode} · ${plan.units.size} characters · Equipped snapshot loaded ${captured}.`, ...caveats].join(' ');
}

if (typeof document !== 'undefined') {
  initialize().catch(error => { document.getElementById('status').textContent = error.message; });
}
