import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAN_STORAGE_KEY, planSummary, readPlans, removePlan, savePlan, validatePlanProposal } from '../plans.js';

const capturedAt = '2026-11-29T07:10:23.000Z';
const unitId = 'UNIT:SEVEN_STAR';
const slots = [2, 3, 4, 5, 6, 7];
const catalog = {
  version: '0.41.1:fixture',
  definitions: slots.map(slot => ({ id: String(450 + slot), slot })),
};

function proposal(allyCode = '578459869') {
  const equippedMods = catalog.definitions.map(({ id }, index) => ({
    id: `mod-${index}`,
    definitionId: id,
    level: 15,
    tier: 2,
    primary: { statId: 5, value: '50000' },
    secondaries: [],
  }));
  return {
    schemaVersion: 1,
    kind: 'swgoh-tracker-roster-remod',
    generatedAt: capturedAt,
    catalogVersion: catalog.version,
    mode: 'custom',
    priority: [unitId],
    assignments: [{
      unitId,
      priority: 1,
      name: 'Unit',
      slots: equippedMods.map((mod, index) => ({
        slot: slots[index],
        modId: mod.id,
        definitionId: mod.definitionId,
        originalOwnerId: unitId,
        previousModId: mod.id,
      })),
    }],
    originalSnapshot: {
      schemaVersion: 1,
      allyCode,
      inventoryScope: 'equipped-only',
      source: 'http://localhost:3200',
      fetchedAt: capturedAt,
      name: 'Player',
      roster: [{ id: unitId, equippedMods }],
    },
  };
}

test('validates a saved proposal and preserves historical source versions', () => {
  const plan = proposal();
  assert.equal(validatePlanProposal(plan, catalog), plan);
  assert.deepEqual(planSummary(plan), {
    assigned: 1, skipped: null, changedSlots: 0, applyMoves: null, restoreMoves: null, equipped: 6, unequipped: 0,
  });
  assert.throws(() => validatePlanProposal({ ...plan, schemaVersion: 2 }), /version 1/);
  assert.throws(() => validatePlanProposal({ ...plan, catalogVersion: '' }), /catalog version/);
  const mismatched = structuredClone(plan);
  const [first, second] = mismatched.assignments[0].slots;
  [first.slot, second.slot] = [second.slot, first.slot];
  assert.throws(() => validatePlanProposal(mismatched, catalog), /source game-data catalog/);
  assert.equal(validatePlanProposal(plan, { ...catalog, version: 'newer-version' }), plan);
});

test('rejects duplicate assignments and mismatched ownership', () => {
  const plan = proposal();
  plan.assignments[0].slots[0].originalOwnerId = null;
  assert.throws(() => validatePlanProposal(plan), /ownership/);
  const duplicate = proposal();
  duplicate.assignments[0].slots[1].modId = duplicate.assignments[0].slots[0].modId;
  assert.throws(() => validatePlanProposal(duplicate), /repeated mod slot assignment/);
  const supplemented = proposal();
  const source = supplemented.originalSnapshot;
  source.inventoryScope = 'equipped-plus-imported';
  source.inventoryImport = { capturedAt, importedAt: capturedAt };
  source.unequippedMods = [source.roster[0].equippedMods[0]];
  assert.throws(() => validatePlanProposal(supplemented), /duplicate or invalid unequipped mod/);
  source.inventoryScope = 'equipped-only';
  assert.throws(() => validatePlanProposal(supplemented), /equipped-only proposal/);
});

test('saves plans across accounts and deletes by record ID', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const first = savePlan(storage, proposal(), '  Weekend plan  ');
  const second = savePlan(storage, proposal('123456789'));
  assert.equal(first.name, 'Weekend plan');
  assert.equal(second.name, 'Player · Custom remod');
  assert.notEqual(first.id, second.id);
  assert.deepEqual(readPlans(storage).map(record => record.proposal.originalSnapshot.allyCode), ['123456789', '578459869']);
  removePlan(storage, first.id);
  assert.deepEqual(readPlans(storage), [second]);
  assert.equal(JSON.parse(values.get(PLAN_STORAGE_KEY)).length, 1);
});
