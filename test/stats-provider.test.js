import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createStatsProvider } from '../stats-provider.js';

const mod = (definitionId = '451', unscaledDecimalValue = '5880001') => ({
  id: 'private-mod-id', definitionId, level: 15, tier: 2,
  primaryStat: { stat: { unitStatId: 48, statValueDecimal: '588', unscaledDecimalValue } },
  secondaryStat: [{ stat: { unitStatId: 5, statValueDecimal: '320000', unscaledDecimalValue: '3200000000' } }],
});
const unit = () => ({
  id: 'private-unit-id', definitionId: 'HERMITYODA:SEVEN_STAR', currentLevel: 85, currentRarity: 7, currentTier: 13,
  equipment: [{ equipmentId: '001', slot: 3 }], skill: [{ id: 'basicskill_HERMITYODA', tier: 6 }],
  relic: { currentTier: 7 }, equippedStatMod: [mod()], otherProfileData: 'private',
});

test('passes exact raw mod values and the same character progression to local Stats', async () => {
  const target = unit();
  const before = structuredClone(target);
  const proposedMods = [mod('463', '9630000')];
  const compare = createStatsProvider('http://127.0.0.1:3223', {
    fetcher: async (url, request) => {
      assert.equal(String(url), 'http://127.0.0.1:3223/api?flags=gameStyle,statIDs');
      assert.equal(request.method, 'POST');
      assert.equal(request.redirect, 'error');
      const [current, proposed] = JSON.parse(request.body);
      assert.equal(current.definitionId, target.definitionId);
      assert.equal(proposed.definitionId, target.definitionId);
      assert.equal(proposed.currentTier, target.currentTier);
      assert.deepEqual(proposed.equipment, target.equipment);
      assert.deepEqual(proposed.relic, target.relic);
      assert.equal(current.equippedStatMod[0].primaryStat.stat.unscaledDecimalValue, '5880001');
      assert.equal(proposed.equippedStatMod[0].primaryStat.stat.unscaledDecimalValue, '9630000');
      assert.equal(current.equippedStatMod[0].id, undefined);
      assert.equal(current.otherProfileData, undefined);
      assert.notEqual(current.id, target.id);
      return Response.json([
        { ...current, stats: { final: { 5: 240, 8: .55, 16: 1.5, 17: .43, 28: 0 } } },
        { ...proposed, stats: { final: { 5: 260, 8: .6, 16: 1.5, 17: .51, 1: 123 } } },
      ]);
    },
  });
  const result = await compare({ unit: target, proposedMods });
  assert.equal(result.available, true);
  assert.deepEqual(result.source, { provider: 'SWGoH Stats', url: 'http://127.0.0.1:3223' });
  assert.deepEqual(result.stats.find(stat => stat.statId === 5),
    { statId: 5, name: 'Speed', unit: 'points', current: 240, proposed: 260, delta: 20 });
  assert.deepEqual(result.stats.find(stat => stat.statId === 8),
    { statId: 8, name: 'Armor', unit: '%', current: 55, proposed: 60, delta: 5 });
  assert.deepEqual(result.stats.find(stat => stat.statId === 17),
    { statId: 17, name: 'Potency', unit: '%', current: 43, proposed: 51, delta: 8 });
  assert.equal(result.stats.find(stat => stat.statId === 1).current, null);
  assert.equal(result.stats.find(stat => stat.statId === 28).current, 0);
  assert.equal(result.stats.find(stat => stat.statId === 28).delta, null);
  assert.deepEqual(target, before);
});

test('keeps calculations optional and refuses remote or unverified destinations', async () => {
  const fetcher = async () => assert.fail('Stats request should not leave the process.');
  for (const url of ['', 'http://example.org:3223', 'http://localhost.example.org/', 'http://localhost@remote.example.com', 'http://user:pw@localhost:3223']) {
    const result = await createStatsProvider(url, { fetcher })({ unit: unit(), proposedMods: [] });
    assert.equal(result.available, false);
    assert.equal(result.reason, url ? 'invalid-config' : 'disabled');
    assert.equal(result.source, null);
  }
});

test('reports incomplete inputs without reconstructing game stats from rounded values', async () => {
  const compare = createStatsProvider('http://localhost:3223', { fetcher: async () => assert.fail('Unexpected fetch.') });
  const u = unit();
  const wrongGear = { ...u, currentTier: 11 };
  const lossyMod = mod();
  delete lossyMod.primaryStat.stat.unscaledDecimalValue;
  for (const input of [
    { unit: u, proposedMods: [lossyMod] },
    { unit: wrongGear, proposedMods: [mod('463')] },
    { unit: u, proposedMods: [mod('451'), mod('351')] },
    { unit: { ...u, equippedStatMod: null }, proposedMods: [] },
  ]) {
    assert.equal((await compare(input)).reason, 'incomplete-input');
  }
});

test('rejects reversed builds or missing comparable stats, and handles HTTP and timeout failures', async () => {
  const input = { unit: unit(), proposedMods: [] };
  const url = 'http://[::1]:3223';
  const badResponses = [
    ({ body }) => Response.json(JSON.parse(body).reverse().map(entry => ({ ...entry, stats: { final: { 5: 300 } } }))),
    ({ body }) => Response.json(JSON.parse(body).map(entry => ({ ...entry, stats: { final: { 5: '300' } } }))),
    () => new Response('invalid JSON'),
  ];
  for (const response of badResponses) {
    const compare = createStatsProvider(url, { fetcher: async (_, request) => response(request) });
    assert.equal((await compare(input)).reason, 'invalid-response');
  }
  const unavailable = createStatsProvider(url, { fetcher: async () => new Response(null, { status: 503 }) });
  assert.equal((await unavailable(input)).reason, 'unavailable');
  const expires = createStatsProvider(url, {
    timeoutMs: 2,
    fetcher: async (_, { signal }) => wait(30, null, { signal }),
  });
  assert.equal((await expires(input)).reason, 'timeout');
});
