import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRaid, raidDefinitions } from '../raid-planner.js';
import { portraitUrl } from '../unit-visuals.js';
import { readRaidHistory, recordRaidScore } from '../raid-history.js';

const units = ids => [...new Set(ids)].map(id => ({ id: `${id}:SEVEN_STAR`, stars: 7, gear: 13, relic: 12 }));

test('ceiling uses the raid-specific relic gate, excludes overlapping units, and obeys the attempt limit', () => {
  const [droids, order66, naboo] = raidDefinitions;
  for (const [raid, expectedAttempts] of [[droids, 5], [order66, 5], [naboo, 4]]) {
    const roster = units(raid.archetypes.flatMap(group => group.slots.flat()));
    const answer = evaluateRaid(roster, { raid });
    assert.equal(answer.attempts.length, expectedAttempts);
    assert.equal(answer.ceiling, expectedAttempts * 3_600_000);
    const ids = answer.attempts.flatMap(attempt => attempt.lineup);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(answer.complete);
  }
  const droidRoster = units(droids.archetypes[0].slots.flat()).map(unit => ({ ...unit, relic: 11 }));
  const cloneRoster = units(order66.archetypes[0].slots.flat()).map(unit => ({ ...unit, relic: 11 }));
  assert.equal(evaluateRaid(droidRoster, { raid: droids }).ceiling, 2_700_000);
  assert.equal(evaluateRaid(cloneRoster, { raid: order66 }).groups[0].variants[0].highest.tier, 7);
});

test('mod coverage does not influence raid ranking and live tags govern imported compositions', () => {
  const raid = raidDefinitions[0];
  const ids = raid.archetypes[0].slots.flat();
  const roster = units(ids);
  const withMods = roster.map(unit => ({ ...unit, mods: 6 }));
  assert.deepEqual(evaluateRaid(roster), evaluateRaid(withMods));
  const tags = new Map(ids.map(id => [id, [raid.tag]]));
  const run = {
    raidId: raid.id, tier: 6, score: 2_400_000, patch: 'test patch',
    team: ids.slice(0, 4).map(unitId => ({ unitId })),
  };
  const answer = evaluateRaid(roster, { raid, runs: [run], raidTagsById: tags });
  assert.ok(answer.groups.some(group => group.id.startsWith('observed-')));
  assert.equal(evaluateRaid(roster, { raid, runs: [run], observedPatch: 'other', raidTagsById: tags })
    .groups.some(group => group.id.startsWith('observed-')), false);
  tags.set(ids[1], []);
  const ineligible = evaluateRaid(roster, { raid, runs: [run], raidTagsById: tags });
  assert.equal(ineligible.ceiling, 0);
  assert.ok(ineligible.groups.find(group => group.id === 'mando').variants[0].gaps
    .some(gap => gap.label.includes('Raid tag')));
});

test('portrait paths are constrained to the configured public character image origin', () => {
  assert.equal(portraitUrl('tex.charui_yodahermit'), 'https://game-assets.swgoh.gg/textures/tex.charui_yodahermit.png');
  for (const input of ['', '../x', 'https://example.com/p', 'tex.charui_test?asset=1']) assert.equal(portraitUrl(input), null);
});

test('archived raids enforce their own cap, team size and attempt count', () => {
  const krayt = raidDefinitions.find(raid => raid.id === 'krayt-dragon-hunt');
  const speeders = raidDefinitions.find(raid => raid.id === 'speeder-bike-pursuit');
  for (const raid of [krayt, speeders]) {
    const roster = units(raid.archetypes.flatMap(group => group.slots.flat()));
    const plan = evaluateRaid(roster, { raid });
    assert.equal(plan.attempts.length, raid.maxAttempts);
    assert.equal(plan.ceiling, raid.maxAttempts * 2_700_000);
    assert.ok(plan.attempts.every(attempt => attempt.lineup.length === raid.maxSquadSize));
  }
});

test('personal raid scores are per account and cannot exceed an eligible tier cap', () => {
  const saved = new Map();
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const run = { raidId: 'droid-destruction', lineup: ['IG90', '4LOM'], tier: 0, score: 280_000, patch: 'November run' };
  recordRaidScore(storage, '578459869', run);
  assert.equal(readRaidHistory(storage, '578459869')[0].score, 280_000);
  assert.deepEqual(readRaidHistory(storage, '123456789'), []);
  assert.throws(() => recordRaidScore(storage, '578459869', { ...run, score: 300_001 }), /tier cap/);
  assert.throws(() => recordRaidScore(storage, '578459869', { ...run, lineup: ['IG90', 'IG90'] }), /valid lineup/);
});
