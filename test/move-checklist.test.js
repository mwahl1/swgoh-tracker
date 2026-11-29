import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMoveChecklist } from '../move-checklist.js';

const catalog = {
  definitions: [
    { id: 'square', slot: 2, rarity: 5 },
    { id: 'square-six', slot: 2, rarity: 6 },
    { id: 'arrow', slot: 3, rarity: 5 },
  ],
};
const mod = (id, definitionId = 'square') => ({ id, definitionId, level: 15 });
const unit = (id, equippedMods = [], gear = 13) => ({ id, level: 85, gear, equippedMods });
const assign = (unitId, ...slots) => ({ unitId, slots });
const square = (modId, originalOwnerId, previousModId) => ({ slot: 2, modId, originalOwnerId, previousModId });
const compact = steps => steps.map(({ modId, fromUnitId, toUnitId }) => [modId, fromUnitId, toUnitId]);

function replay(initial, steps) {
  const current = new Map(initial);
  for (const { modId, slot, fromUnitId, toUnitId } of steps) {
    assert.equal(current.get(modId)?.owner, fromUnitId);
    assert.equal(current.get(modId)?.slot, slot);
    if (toUnitId !== null) {
      assert.ok(![...current.values()].some(item => item.owner === toUnitId && item.slot === slot));
    }
    current.set(modId, { owner: toUnitId, slot });
  }
  return current;
}

test('stages one mod to resolve a cycle and restores each original owner', () => {
  const roster = [unit('A', [mod('a')]), unit('B', [mod('b')]), unit('C', [mod('c')])];
  const assignments = [assign('A', square('b', 'B', 'a')), assign('B', square('c', 'C', 'b')), assign('C', square('a', 'A', 'c'))];
  const plan = buildMoveChecklist({ roster, catalog, assignments });
  assert.equal(plan.applyChecklist.length, 4);
  assert.equal(plan.extraInventorySlots, 1);
  assert.equal(plan.restoreExtraInventorySlots, 1);
  const initial = new Map([['a', { owner: 'A', slot: 2 }], ['b', { owner: 'B', slot: 2 }], ['c', { owner: 'C', slot: 2 }]]);
  const final = replay(initial, plan.applyChecklist);
  assert.deepEqual([...final.values()].map(item => item.owner), ['C', 'A', 'B']);
  assert.deepEqual(replay(final, plan.restoreChecklist), initial);
});

test('clears displaced mods, fills vacancies from inventory and preserves untouched slots', () => {
  const roster = [
    unit('A', [mod('a'), mod('unchanged', 'arrow')]),
    unit('B', [mod('b')]),
    unit('C'),
  ];
  const assignments = [assign('A', square('b', 'B', 'a')), assign('C', square('loose', null, null))];
  const plan = buildMoveChecklist({ roster, catalog, assignments, unequippedMods: [mod('loose')], lockedUnits: ['CANNOT_MOVE'] });
  assert.deepEqual(compact(plan.applyChecklist), [['loose', null, 'C'], ['a', 'A', null], ['b', 'B', 'A']]);
  assert.equal(plan.extraInventorySlots, 0);
  assert.equal(plan.restoreExtraInventorySlots, 0);
  const initial = new Map([
    ['a', { owner: 'A', slot: 2 }], ['b', { owner: 'B', slot: 2 }],
    ['unchanged', { owner: 'A', slot: 3 }], ['loose', { owner: null, slot: 2 }],
  ]);
  const final = replay(initial, plan.applyChecklist);
  assert.deepEqual(replay(final, plan.restoreChecklist), initial);
});

test('rejects locked characters, stale owners and unavailable gear', () => {
  const roster = [unit('A', [mod('a', 'square-six')]), unit('B', [mod('b')], 11)];
  const inputs = { roster, catalog, assignments: [assign('A', square('b', 'B', 'a'))] };
  assert.throws(() => buildMoveChecklist({ ...inputs, lockedUnits: new Set(['B']) }), /locked/i);
  assert.throws(() => buildMoveChecklist({ ...inputs, assignments: [assign('A', square('b', 'C', 'a'))] }), /owner/i);
  assert.throws(() => buildMoveChecklist({ ...inputs, assignments: [assign('A', square('b', 'B', 'wrong'))] }), /slot changed/i);
  assert.throws(() => buildMoveChecklist({ ...inputs, assignments: [assign('B', square('a', 'A', 'b'))] }), /Gear XII/);
  const unchanged = buildMoveChecklist({ ...inputs, assignments: [assign('B', square('b', 'B', 'b'))], lockedUnits: ['B'] });
  assert.deepEqual(unchanged.applyChecklist, []);
});

test('rejects duplicate assignments, inactive slot data and inconsistent catalogs', () => {
  const roster = [unit('A', [mod('a')]), unit('B'), unit('C', null)];
  const inputs = { roster, catalog, assignments: [assign('A', square('a', 'A', 'a'))] };
  assert.throws(() => buildMoveChecklist({ ...inputs, assignments: [...inputs.assignments, assign('B', square('a', 'A', null))] }), /more than once/i);
  assert.throws(() => buildMoveChecklist({ ...inputs, unequippedMods: [mod('a')] }), /duplicate mod/i);
  assert.throws(() => buildMoveChecklist({ ...inputs, assignments: [assign('C', square('a', 'A', null))] }), /equipment unavailable/i);
  assert.throws(() => buildMoveChecklist({ ...inputs, assignments: [assign('B', { slot: 3, modId: 'a' })] }), /different slot/i);
});
