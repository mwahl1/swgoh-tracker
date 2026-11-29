import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeInventory, mergeStoredInventory, readInventory, saveInventory } from '../inventory-data.js';

const allyCode = '578459869';
const capturedAt = '2026-11-28T20:30:00.000Z';
const gameMod = {
  id: 'live-equipped-mod',
  definitionId: '451',
  level: 15,
  tier: 1,
  primary: { statId: 48, value: '588', rolls: 0 },
  secondaries: [{ statId: 5, value: '180000', rolls: 3 }],
};
const snapshot = {
  schemaVersion: 1,
  inventoryScope: 'equipped-only',
  allyCode,
  fetchedAt: capturedAt,
  source: 'http://localhost:3200',
  roster: [{ id: 'HERMITYODA:SEVEN_STAR', equippedMods: [gameMod] }],
};
const importedMod = { ...gameMod, id: 'contributed-unequipped-mod' };
const supplement = {
  schemaVersion: 1,
  kind: 'swgoh-tracker-unequipped-mods',
  allyCode,
  capturedAt,
  unequippedMods: [importedMod],
};
const catalog = { definitions: [{ id: '451', slot: 2 }] };

test('inventory supplement preserves equipped provenance and survives storage round trip', () => {
  const additions = mergeInventory(snapshot, supplement, catalog, capturedAt);
  assert.equal(additions.mods, 1);
  assert.equal(additions.inventoryScope, 'equipped-plus-imported');
  assert.equal(additions.roster[0].equippedMods[0].id, gameMod.id);
  assert.equal(additions.unequippedMods[0].id, importedMod.id);
  assert.deepEqual(additions.inventoryImport, { capturedAt, importedAt: capturedAt });
  const records = new Map();
  const storage = { setItem: (key, value) => records.set(key, value), getItem: key => records.get(key) };
  saveInventory(storage, additions);
  assert.deepEqual(readInventory(storage, allyCode), additions);
  assert.equal(readInventory(storage, '123456789'), null);
  const fresh = { ...snapshot, fetchedAt: '2026-11-28T21:30:00.000Z' };
  const overlaid = mergeStoredInventory(fresh, additions, catalog);
  assert.equal(overlaid.fetchedAt, fresh.fetchedAt);
  assert.deepEqual(overlaid.inventoryImport, additions.inventoryImport);
});

test('inventory merge rejects cross-account, stale collision, duplicate and invalid definitions', () => {
  assert.throws(() => mergeInventory(snapshot, { ...supplement, allyCode: '123456789' }, catalog), /ally code/i);
  assert.throws(() => mergeInventory(snapshot, { ...supplement, unequippedMods: [gameMod] }, catalog), /already equipped/i);
  assert.throws(() => mergeInventory(snapshot, { ...supplement, unequippedMods: [importedMod, importedMod] }, catalog), /duplicate/i);
  assert.throws(() => mergeInventory(snapshot, {
    ...supplement, unequippedMods: [{ ...importedMod, definitionId: '999' }],
  }, catalog), /unknown mod definition/i);
  assert.throws(() => mergeInventory(snapshot, {
    ...supplement, unequippedMods: [{ ...importedMod, primary: { statId: 999, value: '0' } }],
  }, catalog), /unknown mod stat/i);
});
