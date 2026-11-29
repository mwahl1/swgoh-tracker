import { validatePlayerSnapshot } from './inventory-data.js';

export const PLAN_STORAGE_KEY = 'swgoh-tracker:remod-plans:v1';
const planKind = 'swgoh-tracker-roster-remod';
const allyCodePattern = /^[1-9]{9}$/;
const instanceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const definitionPattern = /^\d{1,12}$/;
const maximumFileSize = 8 * 1024 * 1024;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z');
}

export function validatePlanProposal(proposal, catalog = null) {
  if (proposal?.kind !== planKind || proposal.schemaVersion !== 1) {
    throw new Error('Choose a version 1 SWGOH Tracker roster remod proposal.');
  }
  if (typeof proposal.catalogVersion !== 'string' || !proposal.catalogVersion.trim() || proposal.catalogVersion.length > 256) {
    throw new Error('The proposal is missing a valid game-data catalog version.');
  }
  if (!timestamp(proposal.generatedAt)) throw new Error('The proposal has an invalid generation time.');
  if (!['automatic', 'custom'].includes(proposal.mode)) throw new Error('The proposal has an invalid priority mode.');
  const source = proposal.originalSnapshot;
  const matchingCatalog = catalog?.version === proposal.catalogVersion ? catalog : null;
  const snapshot = validatePlayerSnapshot(source, matchingCatalog);
  const knownScope = source.inventoryScope;
  if (proposal.inventoryScope != null && proposal.inventoryScope !== knownScope) {
    throw new Error('The proposal inventory scope differs from its original snapshot.');
  }
  if (knownScope === 'equipped-only' && (source.inventoryImport != null ||
      source.unequippedMods != null && (!Array.isArray(source.unequippedMods) || source.unequippedMods.length > 0))) {
    throw new Error('An equipped-only proposal cannot include an unequipped mod supplement.');
  }
  const unitIds = new Set(snapshot.roster.map(unit => unit.id));
  const mods = new Map(snapshot.roster.flatMap(unit => (unit.equippedMods ?? []).map(mod => [mod.id, {
    definitionId: mod.definitionId, ownerId: unit.id,
  }])));
  const definitions = new Map((matchingCatalog?.definitions ?? []).map(mod => [mod.id, mod]));
  if (knownScope === 'equipped-plus-imported') {
    if (!Array.isArray(source.unequippedMods) || source.unequippedMods.length > 6000 ||
        !timestamp(source.inventoryImport?.capturedAt) || !timestamp(source.inventoryImport?.importedAt)) {
      throw new Error('The original unequipped mod supplement has invalid coverage or timestamps.');
    }
    for (const mod of source.unequippedMods) {
      if (typeof mod?.id !== 'string' || !instanceIdPattern.test(mod.id) || mods.has(mod.id) ||
          typeof mod.definitionId !== 'string' || !definitionPattern.test(mod.definitionId) ||
          matchingCatalog && !definitions.has(mod.definitionId)) {
        throw new Error('The original inventory has a duplicate or invalid unequipped mod.');
      }
      mods.set(mod.id, { definitionId: mod.definitionId, ownerId: null });
    }
  }
  if (!Array.isArray(proposal.priority) || proposal.priority.length > unitIds.size ||
      new Set(proposal.priority).size !== proposal.priority.length ||
      proposal.priority.some(id => !unitIds.has(id))) {
    throw new Error('The proposal has an invalid character priority list.');
  }
  if (!Array.isArray(proposal.assignments) || proposal.assignments.length > proposal.priority.length) {
    throw new Error('The proposal has an invalid assignment list.');
  }
  const assigned = new Set();
  const targets = new Set();
  for (const assignment of proposal.assignments) {
    if (!assignment || !Number.isInteger(assignment.priority) ||
        proposal.priority[assignment.priority - 1] !== assignment.unitId ||
        !unitIds.has(assignment.unitId) || targets.has(assignment.unitId)) {
      throw new Error('The proposal repeats or misidentifies an assigned character.');
    }
    targets.add(assignment.unitId);
    if (!Array.isArray(assignment.slots) || assignment.slots.length !== 6 ||
        new Set(assignment.slots.map(slot => slot?.slot)).size !== 6) {
      throw new Error('A proposal assignment must have six distinct mod slots.');
    }
    for (const slot of assignment.slots) {
      if (!Number.isInteger(slot?.slot) || slot.slot < 2 || slot.slot > 7 ||
          typeof slot.modId !== 'string' || assigned.has(slot.modId)) {
        throw new Error('The proposal has an invalid or repeated mod slot assignment.');
      }
      const mod = mods.get(slot.modId);
      if (!mod || mod.ownerId !== slot.originalOwnerId || mod.definitionId !== slot.definitionId) {
        throw new Error('A proposed mod does not match its original ownership and definition.');
      }
      if (matchingCatalog && definitions.get(mod.definitionId)?.slot !== slot.slot) {
        throw new Error('A proposed mod does not match the slot in the source game-data catalog.');
      }
      if (slot.previousModId != null && mods.get(slot.previousModId)?.ownerId !== assignment.unitId) {
        throw new Error('A previous mod does not match the original owner in the snapshot.');
      }
      assigned.add(slot.modId);
    }
  }
  return proposal;
}

export function planSummary(proposal) {
  return {
    assigned: proposal.assignments.length,
    skipped: Array.isArray(proposal.skipped) ? proposal.skipped.length : null,
    changedSlots: proposal.assignments.reduce((count, assignment) => count +
      assignment.slots.filter(slot => slot.modId !== slot.previousModId).length, 0),
    applyMoves: proposal.checklist?.applyChecklist?.length ?? null,
    restoreMoves: proposal.checklist?.restoreChecklist?.length ?? null,
    equipped: proposal.originalSnapshot.roster.reduce((count, unit) => count + (unit.equippedMods?.length ?? 0), 0),
    unequipped: proposal.originalSnapshot.unequippedMods?.length ?? 0,
  };
}

export function readPlans(storage) {
  const raw = storage.getItem(PLAN_STORAGE_KEY);
  if (raw === null) return [];
  const records = JSON.parse(raw);
  if (!Array.isArray(records) || records.some(record => typeof record?.id !== 'string' ||
      typeof record.name !== 'string' || !timestamp(record.savedAt) ||
      record.proposal?.kind !== planKind || record.proposal.schemaVersion !== 1 ||
      typeof record.proposal.originalSnapshot?.allyCode !== 'string' ||
      !allyCodePattern.test(record.proposal.originalSnapshot.allyCode))) {
    throw new Error('Saved plan data could not be read on this device.');
  }
  return records;
}

export function savePlan(storage, proposal, name = '', catalog = null) {
  validatePlanProposal(proposal, catalog);
  const player = proposal.originalSnapshot.name || proposal.originalSnapshot.allyCode;
  const fallback = typeof proposal.name === 'string' && proposal.name.trim()
    ? proposal.name.trim() : `${player} · ${proposal.mode === 'custom' ? 'Custom' : 'Roster'} remod`;
  const record = {
    id: crypto.randomUUID(),
    name: (name.trim() || fallback).slice(0, 80),
    savedAt: new Date().toISOString(),
    proposal,
  };
  storage.setItem(PLAN_STORAGE_KEY, JSON.stringify([record, ...readPlans(storage)]));
  return record;
}

export function removePlan(storage, id) {
  const records = readPlans(storage);
  storage.setItem(PLAN_STORAGE_KEY, JSON.stringify(records.filter(record => record.id !== id)));
}

function download(record) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(record.proposal, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  const name = record.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'roster-remod';
  link.href = url;
  link.download = `swgoh-${record.proposal.originalSnapshot.allyCode}-${name}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function appendLines(cell, lines) {
  for (const line of lines) {
    const value = document.createElement('div');
    value.textContent = line;
    cell.append(value);
  }
}

function actionButton(name, ariaLabel, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.setAttribute('aria-label', ariaLabel);
  button.addEventListener('click', action);
  return button;
}

function formatDate(value) {
  return timestamp(value) ? dateFormat.format(new Date(value)) : 'Unavailable';
}

function initialize() {
  const element = id => document.getElementById(id);
  const form = element('import-plan');
  const account = element('account');
  const status = element('status');
  const rows = element('library-rows');
  const searchCode = new URLSearchParams(location.search).get('allyCode');
  let scope = allyCodePattern.test(searchCode ?? '') ? searchCode : '';
  let catalog;

  function row(record) {
    const { proposal } = record;
    const { originalSnapshot } = proposal;
    const item = document.createElement('tr');
    const title = document.createElement('th');
    title.scope = 'row';
    appendLines(title, [record.name, originalSnapshot.allyCode]);
    item.append(title);
    const sum = planSummary(proposal);
    appendLines(item.insertCell(), [
      `${sum.assigned} assigned${sum.skipped == null ? '' : ` · ${sum.skipped} skipped`}`,
      `${sum.equipped} equipped${sum.unequipped ? ` · ${sum.unequipped} imported` : ''}`,
      `${sum.changedSlots} changed slots`,
      sum.applyMoves == null ? 'Checklist unavailable' : `${sum.applyMoves} apply · ${sum.restoreMoves} restore moves`,
    ]);
    appendLines(item.insertCell(), [
      `Catalog ${proposal.catalogVersion}${catalog && catalog.version !== proposal.catalogVersion ? ' · historical' : ''}`,
      `Source ${originalSnapshot.source}`,
      `Saved ${formatDate(record.savedAt)}`,
      `Generated ${formatDate(proposal.generatedAt)}`,
      `Snapshot ${formatDate(originalSnapshot.fetchedAt)}`,
    ]);
    const actions = item.insertCell();
    const controls = document.createElement('div');
    controls.className = 'controls';
    if (proposal.checklist) {
      const open = document.createElement('a');
      const params = new URLSearchParams({ planId: record.id, allyCode: originalSnapshot.allyCode });
      open.href = `/move-runner?${params}`;
      open.textContent = 'Open checklist';
      controls.append(open);
    }
    controls.append(
      actionButton('Download', `Download ${record.name}`, () => download(record)),
      actionButton('Delete', `Delete ${record.name}`, () => {
        if (!confirm(`Delete “${record.name}” from this device?`)) return;
        try {
          removePlan(localStorage, record.id);
          render();
          status.textContent = `Deleted ${record.name}.`;
        } catch {
          status.textContent = 'The saved plan could not be deleted.';
        }
      }),
    );
    actions.append(controls);
    return item;
  }

  function render() {
    try {
      const records = readPlans(localStorage);
      const accountOptions = [...new Set(records.map(record => record.proposal.originalSnapshot.allyCode))];
      if (scope && !accountOptions.includes(scope)) accountOptions.push(scope);
      account.replaceChildren(new Option('All accounts', ''), ...accountOptions.sort().map(code => new Option(code, code)));
      account.value = scope;
      const suffix = scope ? `?allyCode=${scope}` : '';
      element('back').href = `/${suffix}`;
      element('remod').href = `/remod${suffix}`;
      const visible = records.filter(record => !scope || record.proposal.originalSnapshot.allyCode === scope);
      rows.replaceChildren(...visible.map(row));
      element('table-region').hidden = visible.length === 0;
      element('count').textContent = visible.length === 0 ? 'No saved plans for this selection.' :
        `${visible.length} saved ${visible.length === 1 ? 'plan' : 'plans'}`;
    } catch {
      rows.replaceChildren();
      element('table-region').hidden = true;
      element('count').textContent = 'Saved plans could not be read on this device.';
    }
  }

  account.addEventListener('change', () => {
    scope = account.value;
    render();
  });
  addEventListener('storage', event => {
    if (event.key === PLAN_STORAGE_KEY) render();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    if (submit.disabled) return;
    const file = element('file').files[0];
    if (!file) return;
    submit.disabled = true;
    try {
      if (file.size > maximumFileSize) throw new Error('The proposal JSON must be 8 MB or smaller.');
      let proposal;
      try { proposal = JSON.parse(await file.text()); } catch { throw new Error('The selected file does not contain valid JSON.'); }
      if (proposal?.checklist != null) {
        const { validateRunnerProposal } = await import('./runner.js');
        validateRunnerProposal(proposal);
      }
      let record;
      try {
        record = savePlan(localStorage, proposal, element('name').value, catalog);
      } catch (error) {
        if (['QuotaExceededError', 'SecurityError'].includes(error.name)) {
          throw new Error('This browser could not save the plan. Keep the JSON file or free space in the plan library.');
        }
        throw error;
      }
      scope = record.proposal.originalSnapshot.allyCode;
      render();
      form.reset();
      const historical = catalog && catalog.version !== record.proposal.catalogVersion;
      status.textContent = historical
        ? `Saved ${record.name}. It uses an older or different game-data catalog.`
        : `Saved ${record.name} on this device.`;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
  render();
  fetch('/api/mod-definitions', { signal: AbortSignal.timeout(10000) })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (!data || data.stale || typeof data.version !== 'string') return;
      catalog = data;
      render();
    })
    .catch(() => {});
}

if (typeof document !== 'undefined' && document.getElementById('import-plan')) initialize();
