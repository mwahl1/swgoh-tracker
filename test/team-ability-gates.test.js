import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateTeam, farmingPriorities, selectTeams } from '../teams.js';

const definition = { id: 'unique_guardian', name: 'Stand Together', maxLevel: 8, upgrades: [] };
const abilities = new Map([[definition.id, definition]]);
const gatedUnit = { id: 'GUARDIAN', stars: 7, gear: 13, relic: 4, mods: 6, skills: [{ id: definition.id, tier: 3 }] };
const substitute = { id: 'SUBSTITUTE', stars: 7, gear: 13, relic: 4, mods: 3, skills: null };
const roster = new Map([[gatedUnit.id, gatedUnit], [substitute.id, substitute]]);
const template = {
  name: 'Guardians',
  gates: { stars: 7, gear: 13, relic: 2 },
  slots: [[gatedUnit.id, substitute.id]],
  abilityGates: [{ unitId: gatedUnit.id, skillId: definition.id, minimumLevel: 7 }],
};

test('ability gates show missing levels and apply to the matching alternative only', () => {
  const result = evaluateTeam(template, roster, null, new Set(), abilities);
  assert.equal(result.ready, 1);
  assert.equal(result.assignment[0].id, substitute.id);
  assert.match(result.slots[0][0].gaps.join(' '), /Stand Together.*level 5 → 7.*2 levels missing/);
  assert.equal(selectTeams([result], roster, null, abilities).teams[0].assignment[0].id, substitute.id);
});

test('a complete skill list defaults an unupgraded ability to level 1 and leaves unknown lists unknown', () => {
  const single = { ...template, slots: [[gatedUnit.id]] };
  const unupgraded = new Map([[gatedUnit.id, { ...gatedUnit, skills: [] }]]);
  const unknown = new Map([[gatedUnit.id, { ...gatedUnit, skills: null }]]);
  const low = evaluateTeam(single, unupgraded, null, new Set(), abilities);
  const unavailable = evaluateTeam(single, unknown, null, new Set(), abilities);
  assert.match(low.slots[0][0].gaps.join(' '), /level 1 → 7.*6 levels missing/);
  assert.match(unavailable.slots[0][0].gaps.join(' '), /level unavailable.*needs 7/);
  assert.equal(unavailable.ready, 0);
  assert.deepEqual(farmingPriorities([low], unupgraded, null, abilities), []);
  assert.equal(evaluateTeam({ ...single, abilityGates: undefined }, unknown, null).ready, 1);
});
