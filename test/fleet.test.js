import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFleetRoster, evaluateFleet } from '../fleet.js';

const ships = [
  { id: 'CAP', name: 'Flagship', capital: true, crew: ['COMMANDER'] },
  { id: 'ONE', name: 'One', capital: false, crew: ['PILOT'] },
  { id: 'TWO', name: 'Two', capital: false, crew: [] },
  { id: 'THREE', name: 'Three', capital: false, crew: [] },
  { id: 'FOUR', name: 'Four', capital: false, crew: ['MISSING'] },
  { id: 'UNOWNED', name: 'Unowned', capital: false, crew: [] },
];
const characters = [{ id: 'COMMANDER', name: 'Commander' }, { id: 'PILOT', name: 'Pilot' }, { id: 'MISSING', name: 'Missing Crew' }];
const roster = [
  { id: 'CAP:SEVEN_STAR', stars: 6, level: 85 },
  { id: 'ONE:SEVEN_STAR', stars: 7, level: 85 },
  { id: 'TWO:SEVEN_STAR', stars: 7, level: 85 },
  { id: 'THREE:SEVEN_STAR', stars: 7, level: 85 },
  { id: 'FOUR:SEVEN_STAR', stars: 5, level: 72 },
  { id: 'UNOWNED:SEVEN_STAR', stars: 0, level: 1 },
  { id: 'COMMANDER:SEVEN_STAR', stars: 7, level: 85, gear: 13, relic: 5 },
  { id: 'PILOT:SEVEN_STAR', stars: 6, level: 80, gear: 9 },
];
const owned = buildFleetRoster(roster, ships, characters);
const formation = { capital: 'CAP', starters: ['ONE', 'TWO', 'THREE'], reserves: [], capacity: 4 };

test('joins owned ships and crew by base ID and retains missing crew information', () => {
  assert.equal(owned.size, 5);
  assert.equal(owned.get('CAP').unit.stars, 6);
  assert.equal(owned.get('CAP').crew[0].unit.relic, 5);
  assert.equal(owned.get('FOUR').crew[0].name, 'Missing Crew');
  assert.equal(owned.get('FOUR').crew[0].unit, undefined);
  assert.deepEqual(owned.get('TWO').crew, []);
});

test('checks fleet shape, duplicate ships, ownership, ship roles and selected reserve allowance', () => {
  assert.equal(evaluateFleet(formation, owned).valid, true);
  assert.match(evaluateFleet({ ...formation, starters: ['ONE', 'TWO'] }, owned).errors.join(' '), /three starters/i);
  assert.match(evaluateFleet({ ...formation, reserves: ['ONE'] }, owned).errors.join(' '), /only once/i);
  assert.match(evaluateFleet({ ...formation, reserves: ['FOUR'], capacity: 0 }, owned).errors.join(' '), /reinforcement slot/i);
  assert.match(evaluateFleet({ ...formation, capital: 'ONE' }, owned).errors.join(' '), /capital ship/i);
  assert.match(evaluateFleet({ ...formation, reserves: ['UNOWNED'] }, owned).errors.join(' '), /outside the owned/i);
});

test('reports ship and crew progression gaps independently from formation validity', () => {
  const result = evaluateFleet({ ...formation, reserves: ['FOUR'] }, owned, {
    shipStars: 6, shipLevel: 85, crewStars: 7, crewGear: 12,
  });
  assert.equal(result.valid, true);
  const { gaps } = result;
  assert.deepEqual(gaps.get('ONE'), ['Pilot · stars 6 → 7', 'Pilot · gear 9 → 12']);
  assert.deepEqual(gaps.get('FOUR'), ['Ship · stars 5 → 6', 'Ship · level 72 → 85', 'Missing Crew · absent from roster']);
  assert.deepEqual(gaps.get('TWO'), []);
});
