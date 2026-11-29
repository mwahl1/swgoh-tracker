import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureProgression, compareProgression, readProgression, saveProgression } from '../progression-data.js';

const player = {
  schemaVersion: 1,
  allyCode: '578459869',
  source: 'http://localhost:3200',
  name: 'Example player',
};
const snapshot = (minute, roster) => captureProgression({
  ...player, fetchedAt: `2026-11-29T15:${String(minute).padStart(2, '0')}:00.000Z`, roster,
});

test('progression compares base unit identities and keeps unknown fields separate', () => {
  const previous = snapshot(1, [
    { id: 'HERMITYODA:FIVE_STAR', stars: 5, gear: 11, relic: null, level: 85, mods: 0 },
    { id: 'C3POLEGENDARY:SEVEN_STAR', stars: 7, gear: 13, relic: 3, level: 85, mods: 6 },
    { id: 'GRANDMASTERLUKE:SEVEN_STAR', stars: 7 },
  ]);
  const current = snapshot(2, [
    { id: 'HERMITYODA:SEVEN_STAR', stars: 7, gear: 12, relic: 4, level: 85, mods: 3 },
    { id: 'C3POLEGENDARY:SEVEN_STAR', stars: 7, gear: 13, relic: 4, level: 85, mods: 4 },
    { id: 'JEDIKNIGHTLUKE:SEVEN_STAR', stars: 7 },
  ]);
  const result = compareProgression(previous, current);
  assert.deepEqual(result.rows.filter(row => row.kind === 'appeared').map(row => row.id), ['JEDIKNIGHTLUKE']);
  assert.deepEqual(result.rows.filter(row => row.kind === 'absent').map(row => row.id), ['GRANDMASTERLUKE']);
  const yoda = result.rows.find(row => row.id === 'HERMITYODA');
  assert.deepEqual(yoda.changes.map(change => change.field), ['stars', 'gear', 'mods']);
  assert.ok(yoda.unknownFields.includes('relic'));
  const c3po = result.rows.find(row => row.id === 'C3POLEGENDARY');
  assert.deepEqual(c3po.changes.find(change => change.field === 'relic'), { field: 'relic', from: 1, to: 2 });
  assert.deepEqual(c3po.changes.find(change => change.field === 'mods'), { field: 'mods', from: 6, to: 4 });
});

test('missing roster cannot become an empty capture and history stays bounded per account', () => {
  assert.throws(() => snapshot(0, null), /roster/i);
  const entries = new Map();
  const storage = { setItem: (key, value) => entries.set(key, value), getItem: key => entries.get(key) };
  const first = snapshot(0, []);
  for (let minute = 0; minute < 26; minute++) saveProgression(storage, snapshot(minute, []));
  const history = readProgression(storage, player.allyCode);
  assert.equal(history.length, 24);
  assert.notEqual(history[0].fetchedAt, first.fetchedAt);
  assert.equal(history.at(-1).fetchedAt, snapshot(25, []).fetchedAt);
  assert.equal(saveProgression(storage, snapshot(25, [])).length, 24);
  assert.deepEqual(readProgression(storage, '123456789'), []);
  assert.throws(() => compareProgression(first, { ...first, allyCode: '123456789' }), /account/i);
});
