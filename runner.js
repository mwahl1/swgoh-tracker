const idPattern = /^[A-Za-z0-9_.:-]{1,128}$/;
const planKind = 'swgoh-tracker-roster-remod';
const libraryKey = 'swgoh-tracker:remod-plans:v1';
const progressPrefix = 'swgoh-tracker:move-progress:v1:';
const slots = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const setNames = ['', 'Health', 'Offense', 'Defense', 'Speed', 'Critical Chance', 'Critical Damage', 'Potency', 'Tenacity'];
const maxSteps = 18000;

function parseStats(value) {
  if (value == null) return null;
  if (!Number.isInteger(value.statId) || value.statId < 1 || value.statId > 999 ||
      typeof value.value !== 'string' || !/^-?\d{1,24}$/.test(value.value) ||
      (value.rolls != null && (!Number.isInteger(value.rolls) || value.rolls < 0 || value.rolls > 32))) {
    throw new Error('The proposal contains invalid mod stats.');
  }
  return { statId: value.statId, value: value.value, rolls: value.rolls ?? null };
}

function parseStep(step) {
  const validOwner = value => value === null || (typeof value === 'string' && idPattern.test(value));
  if (!step || typeof step.modId !== 'string' || !idPattern.test(step.modId) ||
      typeof step.definitionId !== 'string' || !idPattern.test(step.definitionId) ||
      !Number.isInteger(step.slot) || step.slot < 2 || step.slot > 7 ||
      !Number.isInteger(step.rarity) || step.rarity < 1 || step.rarity > 6 ||
      (step.level != null && (!Number.isInteger(step.level) || step.level < 1 || step.level > 15)) ||
      (step.setId != null && (typeof step.setId !== 'string' || !idPattern.test(step.setId))) ||
      (step.secondaries != null && (!Array.isArray(step.secondaries) || step.secondaries.length > 4)) ||
      !validOwner(step.fromUnitId) || !validOwner(step.toUnitId) || step.fromUnitId === step.toUnitId) {
    throw new Error('The proposal contains an invalid move.');
  }
  return {
    modId: step.modId, definitionId: step.definitionId, slot: step.slot, rarity: step.rarity,
    level: step.level ?? null, setId: step.setId ?? null, primary: parseStats(step.primary),
    secondaries: step.secondaries?.map(parseStats) ?? null,
    fromUnitId: step.fromUnitId, toUnitId: step.toUnitId,
  };
}

function verifyOwnership(snapshot, steps, locks) {
  const roster = new Map();
  const ownership = new Map();
  const slotsByDefinition = new Map();
  const metadataByMod = new Map();
  const occupied = new Map();

  for (const step of steps) {
    if (slotsByDefinition.has(step.definitionId) && slotsByDefinition.get(step.definitionId) !== step.slot) {
      throw new Error('The same definition appears under different mod slots.');
    }
    slotsByDefinition.set(step.definitionId, step.slot);
    const { fromUnitId, toUnitId, ...metadata } = step;
    const signature = JSON.stringify(metadata);
    if (metadataByMod.has(step.modId) && metadataByMod.get(step.modId) !== signature) {
      throw new Error('The same mod appears with inconsistent move details.');
    }
    metadataByMod.set(step.modId, signature);
  }

  function addMods(mods, owner) {
    for (const mod of mods) {
      if (typeof mod?.id !== 'string' || !idPattern.test(mod.id) || ownership.has(mod.id)) {
        throw new Error('The source snapshot contains invalid or duplicate mod IDs.');
      }
      ownership.set(mod.id, { owner, mod });
      const slot = slotsByDefinition.get(mod.definitionId);
      if (owner !== null && slot !== undefined) {
        const unitSlots = occupied.get(owner);
        if (unitSlots.has(slot)) throw new Error('The source snapshot has a duplicate occupied slot.');
        unitSlots.set(slot, mod.id);
      }
    }
  }

  for (const unit of snapshot.roster) {
    if (typeof unit?.id !== 'string' || !idPattern.test(unit.id) || roster.has(unit.id) ||
        (unit.equippedMods != null && !Array.isArray(unit.equippedMods))) {
      throw new Error('The source snapshot contains an invalid or duplicate character.');
    }
    roster.set(unit.id, unit);
    occupied.set(unit.id, new Map());
    addMods(unit.equippedMods ?? [], unit.id);
  }
  addMods(snapshot.unequippedMods ?? [], null);

  for (const step of steps) {
    const { modId, definitionId, rarity, fromUnitId, toUnitId, slot } = step;
    const original = ownership.get(modId);
    if (!original || original.owner !== fromUnitId || original.mod.definitionId !== definitionId ||
        (original.mod.level != null && original.mod.level !== step.level)) {
      throw new Error(`Move ownership or metadata for ${modId} conflicts with the original snapshot.`);
    }
    for (const unitId of [fromUnitId, toUnitId]) {
      if (unitId === null) continue;
      const unit = roster.get(unitId);
      if (!unit || !Array.isArray(unit.equippedMods) || locks.has(unitId) ||
          unit.combatType === 2 || (unit.level != null && unit.level < 50) ||
          (rarity === 6 && !(unit.gear >= 12))) {
        throw new Error(`Move uses an unavailable, locked, or ineligible character: ${unitId}.`);
      }
    }
    if (toUnitId !== null && occupied.get(toUnitId).has(slot)) {
      throw new Error(`Move would overwrite an occupied mod slot on ${toUnitId}.`);
    }
    if (fromUnitId !== null) occupied.get(fromUnitId).delete(slot);
    if (toUnitId !== null) occupied.get(toUnitId).set(slot, modId);
    original.owner = toUnitId;
  }

  return new Map([...roster].map(([id, unit]) => [id, typeof unit.name === 'string' ? unit.name.slice(0, 160) : id.split(':')[0]]));
}

export function inventorySpaceRequired(steps) {
  let extra = 0;
  let peak = 0;
  for (const step of steps) {
    extra += Number(step.toUnitId === null) - Number(step.fromUnitId === null);
    peak = Math.max(peak, extra);
  }
  return peak;
}

export function validateRunnerProposal(proposal) {
  const snapshot = proposal?.originalSnapshot;
  const checklist = proposal?.checklist;
  if (proposal?.schemaVersion !== 1 || proposal.kind !== planKind ||
      typeof proposal.generatedAt !== 'string' || !Number.isFinite(Date.parse(proposal.generatedAt)) ||
      typeof snapshot?.allyCode !== 'string' || !/^[1-9]{9}$/.test(snapshot.allyCode) ||
      !Array.isArray(snapshot.roster) || snapshot.roster.length > 3000 ||
      (snapshot.unequippedMods != null && !Array.isArray(snapshot.unequippedMods))) {
    throw new Error('Choose a version 1 roster remod proposal exported by SWGOH Tracker.');
  }
  if (!Array.isArray(checklist?.applyChecklist) || !Array.isArray(checklist.restoreChecklist) ||
      checklist.applyChecklist.length !== checklist.restoreChecklist.length ||
      checklist.applyChecklist.length > maxSteps) {
    throw new Error('The proposal has no usable apply and restore checklist.');
  }
  const apply = checklist.applyChecklist.map(parseStep);
  const restore = checklist.restoreChecklist.map(parseStep);
  for (let index = 0; index < apply.length; index++) {
    const step = apply[apply.length - 1 - index];
    const reverse = { ...step, fromUnitId: step.toUnitId, toUnitId: step.fromUnitId };
    if (JSON.stringify(reverse) !== JSON.stringify(restore[index])) {
      throw new Error('The restore checklist does not exactly reverse the apply checklist.');
    }
  }
  const lockedUnits = proposal.lockedUnits ?? [];
  if (!Array.isArray(lockedUnits) || lockedUnits.some(id => typeof id !== 'string' || !idPattern.test(id))) {
    throw new Error('The proposal contains invalid character locks.');
  }
  const names = verifyOwnership(snapshot, apply, new Set(lockedUnits));
  return {
    allyCode: snapshot.allyCode, generatedAt: proposal.generatedAt,
    name: typeof snapshot.name === 'string' ? snapshot.name.slice(0, 160) : snapshot.allyCode,
    apply, restore, names, extraInventorySlots: inventorySpaceRequired(apply),
    restoreExtraInventorySlots: inventorySpaceRequired(restore),
  };
}

export function remainingMoves(plan, applied, direction) {
  if (!Number.isInteger(applied) || applied < 0 || applied > plan.apply.length ||
      (direction !== 'apply' && direction !== 'restore')) throw new Error('The move checkpoint is invalid.');
  return direction === 'restore' ? plan.restore.slice(plan.apply.length - applied) : plan.apply.slice(applied);
}

async function progressKey(plan) {
  const signature = JSON.stringify([plan.allyCode, plan.generatedAt, plan.apply.map(step =>
    [step.modId, step.slot, step.fromUnitId, step.toUnitId])]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signature));
  return progressPrefix + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function readProgress(storage, key, maximum) {
  const stored = JSON.parse(storage.getItem(key));
  if (stored === null) return { applied: 0, direction: 'apply' };
  if (!Number.isInteger(stored.applied) || stored.applied < 0 || stored.applied > maximum ||
      (stored.direction !== 'apply' && stored.direction !== 'restore')) {
    throw new Error('Saved progress is invalid. Check the current layout before using this plan.');
  }
  return stored;
}

function runPage(form) {
  const element = id => document.getElementById(`runner-${id}`);
  const status = element('status');
  const next = element('next');
  const workspace = element('workspace');
  const submit = element('open');
  const complete = element('complete');
  const params = new URLSearchParams(location.search);
  const initialAllyCode = params.get('allyCode');
  if (/^[1-9]{9}$/.test(initialAllyCode ?? '')) element('back').href = `/remod?allyCode=${initialAllyCode}`;

  let current;
  let checkpoint;
  let key;
  let storage;
  let generation = 0;

  function describe(step) {
    const ownerName = id => id === null ? 'Unequipped inventory' : current.names.get(id) ?? id;
    const shape = slots[step.slot - 2];
    const set = step.setId == null ? '' : (setNames[Number(step.setId)] || `Set ${step.setId}`);
    return [
      `${ownerName(step.fromUnitId)} → ${ownerName(step.toUnitId)}`,
      shape, set, `${step.rarity} dots`, step.level == null ? '' : `Level ${step.level}`,
    ].filter(Boolean).join(' · ');
  }

  function render() {
    const total = current.apply.length;
    const { applied, direction } = checkpoint;
    const remaining = remainingMoves(current, applied, direction);
    const restoring = direction === 'restore';
    const step = remaining[0];
    element('apply').checked = !restoring;
    element('restore').checked = restoring;
    element('progress').max = total || 1;
    element('progress').value = applied;
    element('progress-label').textContent = `${applied.toLocaleString()} of ${total.toLocaleString()} moves applied`;
    const space = inventorySpaceRequired(remaining);
    element('capacity').textContent = remaining.length
      ? `${remaining.length.toLocaleString()} remaining · ${space.toLocaleString()} additional free inventory slots needed at peak.`
      : '';
    next.textContent = step ? describe(step)
      : restoring ? 'The confirmed moves are fully restored.'
        : total ? 'Every apply move has been confirmed.' : 'The proposal requires no moves.';
    const statLabels = new Map([[1, 'Health'], [5, 'Speed'], [16, 'Critical Damage'], [17, 'Potency'], [18, 'Tenacity'],
      [28, 'Protection'], [41, 'Offense'], [42, 'Defense'], [48, 'Offense'], [49, 'Defense'], [52, 'Accuracy'],
      [53, 'Critical Chance'], [54, 'Critical Avoidance'], [55, 'Health'], [56, 'Protection']]);
    const flatStats = new Set([1, 5, 28, 41, 42]);
    const statLabel = stat => {
      if (!statLabels.has(stat.statId)) return `Stat ${stat.statId}, raw ${stat.value}`;
      const flat = flatStats.has(stat.statId);
      const value = Number(stat.value) / (flat ? 10000 : 100);
      return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${flat ? '' : '%'} ${statLabels.get(stat.statId)}`;
    };
    element('stats').textContent = step ? [
      step.primary && `Primary ${statLabel(step.primary)}`,
      ...(step.secondaries ?? []).filter(Boolean).map(statLabel),
      `Mod ${step.modId}`,
    ].filter(Boolean).join(' · ') : '';
    complete.disabled = !step;
    complete.textContent = restoring ? 'Confirm restoration in game' : 'Confirm move completed in game';
    element('preview').hidden = !remaining.length;
    element('upcoming').start = (restoring ? total - applied : applied) + 1;
    element('upcoming').replaceChildren(...remaining.slice(0, 15).map(move => {
      const item = document.createElement('li');
      item.textContent = describe(move);
      return item;
    }));
  }

  async function open(proposal, note, token) {
    const candidate = validateRunnerProposal(proposal);
    const candidateKey = await progressKey(candidate);
    if (token !== generation) return;
    let saved = { applied: 0, direction: 'apply' };
    let candidateStorage;
    try {
      candidateStorage = localStorage;
      candidateStorage.getItem(candidateKey);
    } catch {
      candidateStorage = null;
    }
    if (candidateStorage) saved = readProgress(candidateStorage, candidateKey, candidate.apply.length);
    current = candidate;
    checkpoint = saved;
    key = candidateKey;
    storage = candidateStorage;
    element('back').href = `/remod?allyCode=${current.allyCode}`;
    element('player').textContent = current.name;
    element('plan').textContent = [note, current.allyCode, new Date(current.generatedAt).toLocaleString()].join(' · ');
    status.textContent = storage ? (saved.applied ? 'Saved progress restored.' : 'Proposal ready.')
      : 'Browser storage is unavailable. Progress lasts until you close this page.';
    render();
    workspace.hidden = false;
  }

  function save(nextValue) {
    if (storage) {
      try {
        const saved = readProgress(storage, key, current.apply.length);
        if (saved.applied !== checkpoint.applied || saved.direction !== checkpoint.direction) {
          checkpoint = saved;
          status.textContent = 'Progress changed in another tab. Check the next move before continuing.';
          render();
          return;
        }
      } catch (error) {
        status.textContent = `Progress could not be saved. ${error.message}`;
        complete.disabled = true;
        return;
      }
      try {
        storage.setItem(key, JSON.stringify(nextValue));
      } catch {
        storage = null;
        checkpoint = nextValue;
        status.textContent = 'Progress is recorded for this page only. Keep this page open because your saved checkpoint is older.';
        render();
        return;
      }
    }
    checkpoint = nextValue;
    status.textContent = storage ? 'Progress saved on this browser.' : 'Progress recorded for this page only.';
    render();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const file = element('file').files[0];
    if (!file) return;
    const token = ++generation;
    status.textContent = 'Checking the proposal…';
    workspace.hidden = true;
    submit.disabled = true;
    try {
      if (file.size > 15_000_000) throw new Error('Choose a proposal under 15 MB.');
      await open(JSON.parse(await file.text()), file.name, token);
    } catch (error) {
      if (token === generation) status.textContent = error.message;
    } finally {
      if (token === generation) submit.disabled = false;
    }
  });

  for (const direction of ['apply', 'restore']) {
    element(direction).addEventListener('change', () => save({ ...checkpoint, direction }));
  }
  complete.addEventListener('click', () => {
    if (complete.disabled) return;
    const amount = checkpoint.direction === 'restore' ? -1 : 1;
    save({ ...checkpoint, applied: checkpoint.applied + amount });
  });
  window.addEventListener('storage', event => {
    if (!current || event.key !== key || !storage) return;
    try {
      if (event.newValue === null && checkpoint.applied > 0) {
        throw new Error('Saved progress was removed in another tab. Check the current layout before using this plan.');
      }
      checkpoint = readProgress(storage, key, current.apply.length);
      status.textContent = 'Saved progress changed in another tab.';
      render();
    } catch (error) {
      status.textContent = error.message;
      complete.disabled = true;
    }
  });

  const libraryId = params.get('planId');
  if (libraryId) {
    const token = ++generation;
    try {
      const library = JSON.parse(localStorage.getItem(libraryKey));
      const selected = Array.isArray(library) && library.find(entry => entry?.id === libraryId);
      if (!selected || (initialAllyCode && selected.proposal?.originalSnapshot?.allyCode !== initialAllyCode)) {
        throw new Error('Saved proposal unavailable for this account. You can open an exported JSON file.');
      }
      open(selected.proposal, String(selected.name ?? 'Saved proposal'), token).catch(error => {
        if (token === generation) status.textContent = error.message;
      });
    } catch (error) {
      status.textContent = error.message;
    }
  }
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('runner-form');
  if (form) runPage(form);
}
