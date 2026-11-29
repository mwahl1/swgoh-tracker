import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchDatacron, normalizeDatacrons } from '../datacrons.js';

const data = {
  sets: [{ id: 35, name: 'Example set' }],
  abilityDescriptions: { 'clone-bonus': 'Example ability effect.' },
  datacrons: [{
    id: 'datacron-1', setId: 35, locked: false, focused: true,
    tag: ['lightside'],
    affix: [
      { statType: 48, statValue: '12345678901234567890', requiredUnitTier: 2 },
      { statType: 1, statValue: '0', abilityId: 'clone-bonus', targetRule: 'target_clone', tag: ['clonetrooper'] },
    ],
  }, {
    id: 'datacron-2', setId: 36, level: 6, affix: [{ tag: ['darkside'] }],
  }],
};

test('datacrons keep raw affix values, exact levels and metadata coverage separate', () => {
  const [first, second] = normalizeDatacrons(data);
  assert.equal(first.setName, 'Example set');
  assert.equal(first.level, null);
  assert.equal(first.affixes.length, 2);
  assert.equal(first.affixes[0].statValue, '12345678901234567890');
  assert.equal(first.affixes[1].description, 'Example ability effect.');
  assert.equal(first.affixes[1].kind, 'ability');
  assert.equal(second.setName, 'Set 36');
  assert.equal(second.level, 6);
  assert.equal(second.locked, null);
  assert.equal(second.affixes[0].kind, 'unknown');
  assert.throws(() => normalizeDatacrons({ datacrons: null }), /did not include/i);
});

test('datacron filters match set, state and affix text without guessing missing state', () => {
  const [first, second] = normalizeDatacrons(data);
  assert.equal(matchDatacron(first, { set: '35', affix: 'ability', state: 'focused', query: 'clone' }), true);
  assert.equal(matchDatacron(first, { affix: 'stat', query: 'clone' }), false);
  assert.equal(matchDatacron(first, { state: 'unlocked', query: 'lightside' }), true);
  assert.equal(matchDatacron(second, { state: 'unlocked' }), false);
  assert.equal(matchDatacron(second, { state: 'unknown', query: 'darkside' }), true);
});
