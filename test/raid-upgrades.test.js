import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRaid } from '../raid-planner.js';
import { rankRaidUpgrades } from '../raid-upgrades.js';

const tiers = [
  { tier: 0, stars: 4, gear: 1, relic: 0, cap: 300000 },
  { tier: 1, stars: 4, gear: 12, relic: 0, cap: 450000 },
  { tier: 2, stars: 4, gear: 13, relic: 2, cap: 600000 },
];
const group = (id, ...lineup) => ({ id, name: id, slots: lineup.map(unit => [unit]) });
const unit = (id, gear = 13, relic = 6, stars = 7) => ({ id: `${id}:SEVEN_STAR`, stars, gear, relic });
const config = (...archetypes) => ({ raid: { id: 'test-raid', tiers, archetypes, eraGated: new Set(['ERA']) } });

test('ranks a single progression investment by improvement in the non-overlap ceiling', () => {
  const roster = [unit('A'), unit('B', 12, 0), unit('C')];
  const copy = structuredClone(roster);
  const options = config(group('Top attempt', 'A', 'B'), group('Independent attempt', 'C'));
  const baseline = evaluateRaid(roster, options);
  const [upgrade] = rankRaidUpgrades(roster, options, baseline);
  assert.equal(upgrade.id, 'B');
  assert.equal(upgrade.unlock, false);
  assert.equal(upgrade.hypothetical, true);
  assert.equal(upgrade.baselineCeiling, 1050000);
  assert.equal(upgrade.upgradedCeiling, 1200000);
  assert.equal(upgrade.delta, 150000);
  assert.deepEqual(upgrade.changes, [{ field: 'gear', from: 12, to: 13 }, { field: 'relic', from: 0, to: 2 }]);
  assert.deepEqual(upgrade.affectedAttempts, [
    { name: 'Top attempt', lineup: ['A', 'B'], tier: 2, cap: 600000, previousTier: 1, previousCap: 450000 },
  ]);
  assert.deepEqual(roster, copy);
});

test('suggests an unlock that fills an independent attempt, and stops at its entry gate', () => {
  const roster = [unit('A'), unit('B')];
  const options = config(group('Current', 'A'), group('Unlock target', 'B', 'MISSING'));
  const [upgrade] = rankRaidUpgrades(roster, options);
  assert.equal(upgrade.id, 'MISSING');
  assert.equal(upgrade.unlock, true);
  assert.deepEqual(upgrade.target, { stars: 4, gear: 1, relic: 0 });
  assert.equal(upgrade.affectedAttempts[0].previousTier, null);
  assert.equal(upgrade.delta, 300000);
});

test('rejects plans blocked by two characters, role conflicts, or unconfirmed era membership', () => {
  const roster = [unit('A'), unit('ERA')];
  const options = config(group('Current', 'A'), group('Overlaps', 'A', 'MISSING'), group('Two missing', 'B', 'C'), group('Era', 'ERA'));
  assert.deepEqual(rankRaidUpgrades(roster, options), []);
});

test('deduplicates equivalent gates and orders useful suggestions by ceiling gain', () => {
  const roster = [unit('A'), unit('B'), unit('C', 12, 0)];
  const options = config(group('Unlock', 'NEW'), group('Duplicate option', 'B', 'NEW'), group('Improve', 'C'), group('Raid ready', 'A'));
  const upgrades = rankRaidUpgrades(roster, options);
  assert.deepEqual(upgrades.map(upgrade => [upgrade.id, upgrade.delta]), [['NEW', 300000], ['C', 150000]]);
});
