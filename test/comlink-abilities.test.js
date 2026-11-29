import assert from 'node:assert/strict';
import test from 'node:test';
import { abilityProgress, createAbilityCatalog } from '../comlink-abilities.js';

const definition = {
  id: 'unique_example',
  name: 'Example ability',
  maxLevel: 9,
  upgrades: [
    { level: 8, kind: 'zeta' },
    { level: 9, kind: 'omicron', mode: 'Grand Arena', modeId: 9 },
  ],
};

test('converts raw player skill tiers and compares each special upgrade at its own level', () => {
  const progress = abilityProgress(definition, [{ id: 'unique_example', tier: 6 }]);
  assert.equal(progress.currentLevel, 8);
  assert.equal(progress.missingLevels, 1);
  assert.deepEqual(progress.upgrades, [
    { level: 8, kind: 'zeta', acquired: true },
    { level: 9, kind: 'omicron', mode: 'Grand Arena', modeId: 9, acquired: false },
  ]);
  assert.equal(abilityProgress(definition, [{ id: 'unique_example', tier: 7 }]).upgrades[1].acquired, true);
});

test('distinguishes level one from unknown or inconsistent player data', () => {
  assert.equal(abilityProgress(definition, []).currentLevel, 1);
  assert.equal(abilityProgress(definition, [{ id: 'different', tier: 0 }]).currentLevel, 1);
  for (const skills of [null, undefined, [{ id: 'unique_example', tier: -1 }], [{ id: 'unique_example', tier: 99 }], [{ id: 'unique_example', tier: '6' }]]) {
    const progress = abilityProgress(definition, skills);
    assert.equal(progress.currentLevel, null);
    assert.equal(progress.missingLevels, null);
    assert.equal(progress.upgrades[0].acquired, null);
  }
});

test('resolves localized ability names from links and preserves versioned catalog metadata', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push(url.pathname);
    if (url.pathname === '/metadata') {
      return Response.json({ latestGamedataVersion: 'game-v1', latestLocalizationBundleVersion: 'loc-v1' });
    }
    if (url.pathname === '/localization') {
      assert.deepEqual(body, { payload: { id: 'loc-v1:ENG_US' }, unzip: true });
      return Response.json({ 'Loc_ENG_US.txt': 'ABILITY_EXAMPLE_NAME|Example ability\nDEFENSE_UP_NAME_KEY|Defense Up' });
    }
    assert.equal(url.pathname, '/data');
    assert.deepEqual(body.payload, { version: 'game-v1', includePveUnits: false, items: '2097156' });
    return Response.json({
      ability: [{ id: 'ability_link', nameKey: 'ABILITY_EXAMPLE_NAME' }],
      skill: [
        {
          id: definition.id, nameKey: 'DEFENSE_UP_NAME_KEY', abilityReference: 'ability_link',
          omicronMode: 9, tier: [...Array.from({ length: 6 }, () => ({})), { isZetaTier: true }, { isOmicronTier: true }],
        },
        { id: 'skill_without_name', nameKey: 'DEFENSE_UP_NAME_KEY', tier: [] },
        { id: 'skill_new_mode', abilityReference: 'ability_link', omicronMode: 99, tier: [{ isOmicronTier: true }] },
      ],
    });
  });
  const getCatalog = createAbilityCatalog('http://localhost:3200');
  const [first, second] = await Promise.all([getCatalog(), getCatalog()]);
  assert.deepEqual(first, second);
  assert.deepEqual(requests.sort(), ['/data', '/localization', '/metadata']);
  assert.equal(first.version, 'game-v1');
  assert.equal(first.source, 'http://localhost:3200');
  assert.equal(first.stale, false);
  assert.equal(first.localized, true);
  assert.ok(Number.isFinite(Date.parse(first.fetchedAt)));
  assert.deepEqual(first.abilities[0], definition);
  assert.deepEqual(first.abilities[1], { id: 'skill_without_name', name: 'skill_without_name', maxLevel: 1, upgrades: [] });
  assert.deepEqual(first.abilities[2].upgrades, [{ level: 2, kind: 'omicron', modeId: 99 }]);
});

test('uses ability identifiers if localization is unavailable and rejects malformed definitions', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname === '/metadata') {
      return Response.json({ latestGamedataVersion: 'game-v1', latestLocalizationBundleVersion: 'loc-v1' });
    }
    if (url.pathname === '/localization') return new Response(null, { status: 502 });
    return Response.json({ ability: [{ id: 'ability', nameKey: 'KEY' }], skill: [{ id: 'skill', abilityReference: 'ability', tier: [] }] });
  });
  const catalog = await createAbilityCatalog('http://localhost:3200')();
  assert.equal(catalog.localized, false);
  assert.equal(catalog.abilities[0].name, 'skill');
  fetch.mock.mockImplementation(async url => url.pathname === '/metadata'
    ? Response.json({ latestGamedataVersion: 'game-v1' })
    : Response.json({ ability: [], skill: [{ id: 'broken', tier: null }] }));
  await assert.rejects(createAbilityCatalog('http://localhost:3200')(), /Comlink returned/);
});
