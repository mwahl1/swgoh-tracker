import assert from 'node:assert/strict';
import test from 'node:test';
import { grandArenaReferences } from '../gac-lineups.js';
import { evaluateTeam, rankRosterFits } from '../teams.js';

test('players get Grand Arena examples sized to the selected format', () => {
  for (const [mode, count] of [['gac3', 3], ['gac5', 5]]) {
    assert.ok(grandArenaReferences(mode).every(team => team.slots.length === count));
  }
  assert.deepEqual(grandArenaReferences('raid'), []);
});

test('a stronger owned substitute fills the reference spot and a complete team ranks first', () => {
  const phoenix = grandArenaReferences('gac3').find(team => team.name.includes('Hera'));
  const unit = (gear, relic, mods) => ({ gear, relic, stars: 7, mods });
  const roster = new Map([
    ['HERASYNDULLAS3', unit(13, 5, 6)], ['CAPTAINREX', unit(13, 5, 6)],
    ['CHOPPERS3', unit(8, 0, 6)], ['KANANJARRUSS3', unit(13, 6, 1)],
  ]);
  const [best] = rankRosterFits(grandArenaReferences('gac3').map(team => evaluateTeam(team, roster)));
  assert.equal(best.template.name, phoenix.name);
  assert.equal(best.assignment[2].id, 'KANANJARRUSS3');
  assert.equal(best.slots[2][0].id, 'CHOPPERS3');
  const incomplete = new Map(roster);
  incomplete.delete('CAPTAINREX');
  assert.equal(evaluateTeam(phoenix, incomplete).assignment[1], null);
});
