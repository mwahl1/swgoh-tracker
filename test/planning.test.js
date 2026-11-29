import assert from 'node:assert/strict';
import test from 'node:test';
import { recommendMods } from '../optimize.js';
import { planRoster } from '../remod.js';
import { evaluateTeam, farmingPriorities, selectTeams } from '../teams.js';
import { getModSpeed, planSpeedSwap } from '../speed-tuning.js';

const slots = [2, 3, 4, 5, 6, 7];
const catalog = {
  definitions: slots.flatMap(slot => [
    { id: `five-dots-${slot}`, slot, setId: 'health', rarity: 5 },
    { id: `six-dots-${slot}`, slot, setId: 'health', rarity: 6 },
  ]),
  sets: [{ id: 'health', requiredPieces: 2 }],
};
const mod = (id, definitionId, statId, speed = 0, level = 15) => ({
  id, definitionId, level,
  primary: { statId, value: '0' },
  secondaries: speed ? [{ statId: 5, value: String(speed * 10000) }] : [],
});
const build = {
  sets: [{ modSetId: 'health', quantity: 3 }],
  primaries: slots.map(slot => ({ slot, stat: [1] })),
  secondaries: [5],
};

test('optimizer checks six-dot gear eligibility and preserves tied current mods', () => {
  const target = { id: 'PLAYER', gear: 11, equippedMods: slots.map(slot =>
    mod(`mine-${slot}`, `five-dots-${slot}`, 1)) };
  const donor = { id: 'DONOR', gear: 13, equippedMods: slots.flatMap(slot => [
    mod(`premium-${slot}`, `six-dots-${slot}`, 1, 10),
  ]) };
  const result = recommendMods({ target, roster: [donor, target], catalog, build });
  assert.deepEqual(result.currentScore, result.score);
  assert.equal(result.score.recommendedSetPieces, 6);
  assert.ok(result.slots.every(slot => slot.proposed.owner === target.id));
  const promoted = { ...target, gear: 12 };
  const updated = recommendMods({ target: promoted, roster: [donor, promoted], catalog, build });
  assert.ok(updated.slots.every(slot => slot.proposed.owner === donor.id));
  assert.equal(new Set(updated.slots.map(slot => slot.proposed.mod.id)).size, 6);
});

test('roster remod preserves early assignments when later targets reuse displaced mods', async () => {
  const first = { id: 'A', gear: 13, equippedMods: slots.map(slot => mod(`a-${slot}`, `five-dots-${slot}`, 2)) };
  const later = { id: 'B', gear: 13, equippedMods: [] };
  const donor = { id: 'C', gear: 13, equippedMods: slots.map(slot => mod(`c-${slot}`, `five-dots-${slot}`, 1)) };
  const input = { roster: [first, later, donor], catalog, targets: [first, later].map(unit => ({ unit, build })) };
  const conservative = await planRoster(input);
  const reused = await planRoster({ ...input, reuseDisplaced: true });
  assert.equal(conservative.assignments.length, 1);
  assert.equal(reused.assignments.length, 2);
  assert.deepEqual(reused.assignments[0], conservative.assignments[0]);
  const ids = reused.assignments.flatMap(assignment => assignment.slots.map(slot => slot.modId));
  assert.equal(new Set(ids).size, 12);
});

test('roster remod reserves locked units and labels imported unequipped mods', async () => {
  const locked = { id: 'LOCKED', gear: 13, equippedMods: slots.map(slot =>
    mod(`locked-${slot}`, `five-dots-${slot}`, 1, 8)) };
  const target = { id: 'TARGET', gear: 13, equippedMods: [] };
  const unequippedMods = slots.map(slot => mod(`imported-${slot}`, `five-dots-${slot}`, 1));
  const result = await planRoster({
    roster: [locked, target], catalog, targets: [locked, target].map(unit => ({ unit, build })),
    unequippedMods, lockedUnits: [locked.id],
  });
  assert.equal(result.assignments[0].unitId, target.id);
  assert.ok(result.assignments[0].slots.every(slot => slot.originalOwnerId === null));
  assert.equal(result.skipped[0].unitId, locked.id);
  assert.deepEqual(result.vacancies, []);
});

test('team selection avoids duplicate assignments and checks farming impact with alternatives', () => {
  const roster = new Map([
    ['A', { id: 'A', stars: 7, gear: 13, relic: 4, mods: 6 }],
    ['B', { id: 'B', stars: 7, gear: 13, relic: 4, mods: 6 }],
  ]);
  const template = (name, slots) => ({ name, slots, gates: { stars: 7, gear: 13, relic: 2 } });
  const teams = [template('Flexible', [['A', 'B']]), template('A needed', [['A']]),
    template('Two slots', [['A'], ['MISSING', 'B']]), template('Farming', [['A'], ['MISSING']])];
  const results = teams.map(entry => evaluateTeam(entry, roster, null));
  assert.equal(results[2].ready, 2);
  const chosen = selectTeams(results, roster, null);
  assert.equal(chosen.teams.length, 2);
  assert.equal(new Set(chosen.teams.flatMap(team => team.assignment.map(slot => slot.id))).size, 2);
  const priorities = farmingPriorities(results, roster, null);
  assert.deepEqual(priorities.map(item => [item.id, item.unlocked]), [['MISSING', ['Farming']]]);
});

test('speed tuning preserves the set and level-15 state and rejects fractional fixed-point Speed', () => {
  const roster = [
    { id: 'A', level: 85, gear: 11, equippedMods: [mod('a', 'five-dots-2', 1, 1)] },
    { id: 'B', level: 85, gear: 13, equippedMods: [mod('b', 'five-dots-2', 1, 9)] },
    { id: 'C', level: 85, gear: 13, equippedMods: [mod('c', 'six-dots-2', 1, 30)] },
    { id: 'D', level: 85, gear: 13, equippedMods: [mod('d', 'five-dots-2', 1, 30, 12)] },
  ];
  const members = [{ id: 'A', speed: 200 }, { id: 'B', speed: 205 }];
  const result = planSpeedSwap({ members, roster, catalog, gap: 2 });
  assert.deepEqual(result.speeds, [208, 197]);
  assert.equal(result.swap.right.unit.id, 'B');
  assert.equal(getModSpeed({ primary: { statId: 5, value: '65000' }, secondaries: [] }), null);
});
