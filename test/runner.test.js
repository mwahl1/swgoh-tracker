import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMoveChecklist } from '../move-checklist.js';
import { inventorySpaceRequired, remainingMoves, validateRunnerProposal } from '../runner.js';

const square = { id: '451', slot: 2, rarity: 5, setId: '4' };
const mod = id => ({
  id, definitionId: square.id, level: 15, primary: { statId: 41, value: '120000' }, secondaries: [],
});

function proposal() {
  const roster = [
    { id: 'A', name: 'Unit A', level: 85, gear: 13, equippedMods: [mod('a')] },
    { id: 'B', name: 'Unit B', level: 85, gear: 13, equippedMods: [mod('b')] },
  ];
  const assignments = [
    { unitId: 'A', slots: [{ modId: 'b', slot: 2 }] },
    { unitId: 'B', slots: [{ modId: 'a', slot: 2 }] },
  ];
  const checklist = buildMoveChecklist({ roster, catalog: { definitions: [square] }, assignments });
  return {
    schemaVersion: 1,
    kind: 'swgoh-tracker-roster-remod',
    generatedAt: '2026-11-29T13:00:00Z',
    originalSnapshot: { allyCode: '578459869', name: 'Runner target', roster },
    checklist,
  };
}

test('runner validates an exported swap and starts a partial restore with the exact last applied move', () => {
  const plan = validateRunnerProposal(proposal());
  assert.equal(plan.allyCode, '578459869');
  assert.equal(plan.names.get('A'), 'Unit A');
  assert.equal(plan.extraInventorySlots, 1);
  assert.equal(plan.restoreExtraInventorySlots, 1);
  assert.equal(plan.apply.length, 3);
  assert.deepEqual(remainingMoves(plan, 0, 'restore'), []);
  const followed = remainingMoves(plan, 2, 'restore');
  assert.equal(followed.length, 2);
  const step = plan.apply[1];
  assert.deepEqual(followed[0], { ...step, fromUnitId: step.toUnitId, toUnitId: step.fromUnitId });
  assert.deepEqual(remainingMoves(plan, 1, 'apply'), plan.apply.slice(1));
  assert.equal(inventorySpaceRequired(followed), 0);
  assert.throws(() => remainingMoves(plan, 4, 'restore'), /checkpoint/);
});

test('runner rejects incorrect kind, missing checklist, and non-reciprocal restore data', () => {
  const original = proposal();
  assert.throws(() => validateRunnerProposal({ ...original, kind: 'swgoh-tracker-loadout-plan' }), /version 1 roster remod/);
  assert.throws(() => validateRunnerProposal({ ...original, checklist: null }), /no usable/);
  original.checklist.restoreChecklist.reverse();
  assert.throws(() => validateRunnerProposal(original), /exactly reverse/);
});

test('runner rejects reciprocal forgery and locked character operations', () => {
  const forged = proposal();
  forged.checklist.applyChecklist[0].fromUnitId = 'OTHER_OWNER';
  forged.checklist.restoreChecklist.at(-1).toUnitId = 'OTHER_OWNER';
  assert.throws(() => validateRunnerProposal(forged), /ownership/);
  assert.throws(() => validateRunnerProposal({ ...proposal(), lockedUnits: ['B'] }), /locked/);
});

test('runner rejects a reciprocal plan that moves directly into an occupied slot', () => {
  const occupied = proposal();
  const transfer = occupied.checklist.applyChecklist[1];
  occupied.checklist.applyChecklist = [transfer];
  occupied.checklist.restoreChecklist = [{
    ...transfer, fromUnitId: transfer.toUnitId, toUnitId: transfer.fromUnitId,
  }];
  assert.throws(() => validateRunnerProposal(occupied), /occupied mod slot/);
});
