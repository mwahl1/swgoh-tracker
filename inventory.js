import { mergeInventory, mergeStoredInventory, readInventory, saveInventory, validatePlayerSnapshot } from './inventory-data.js';

const element = id => document.getElementById(id);
const input = element('ally-code');
const status = element('status');
const summary = element('summary');
const load = element('load');
const playerImport = element('import-player');
const supplementImport = element('import-supplement');
const supplementFile = element('supplement-file');
const supplementButton = element('import-supplement-button');
const exportButton = element('export');
const removeButton = element('remove-supplement');
const storageKey = 'swgoh-tracker:ally-code';
const allyCodePattern = /^[1-9]{9}$/;
const format = new Intl.NumberFormat();
const maxFileBytes = 2 * 1024 * 1024;
let inventory = null;
let catalogRequest;
let working = false;

async function get(path) {
  const response = await fetch(path);
  if (!response.ok) {
    const info = await response.json().catch(() => ({}));
    throw new Error(info.error || `Request failed with HTTP ${response.status}.`);
  }
  return response.json();
}

function getCatalog() {
  catalogRequest ??= get('/api/mod-definitions').catch(error => {
    catalogRequest = null;
    throw error;
  });
  return catalogRequest;
}

async function readFile(input) {
  const file = input.files[0];
  if (!file) throw new Error('Choose a JSON file first.');
  if (file.size > maxFileBytes) throw new Error('Choose a JSON file smaller than 2 MiB.');
  try {
    return JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('The selected file could not be read as JSON.');
  }
}

function describeAccount(allyCode) {
  for (const id of ['back', 'open-remod', 'open-optimizer']) {
    const link = element(id);
    const url = new URL(link.href);
    url.searchParams.set('allyCode', allyCode);
    link.href = url;
  }
  element('sample').textContent = JSON.stringify({
    schemaVersion: 1,
    kind: 'swgoh-tracker-unequipped-mods',
    allyCode,
    capturedAt: '2026-11-28T20:30:00.000Z',
    unequippedMods: [{
      id: 'your-mod-instance-id',
      definitionId: '451',
      level: 1,
      tier: 1,
      primary: { statId: 48, value: '100', rolls: 0 },
      secondaries: [],
    }],
  }, null, 2);
}

function show(next, hasSavedSupplement = next?.inventoryScope === 'equipped-plus-imported') {
  inventory = next;
  summary.hidden = !inventory;
  removeButton.hidden = !hasSavedSupplement;
  supplementFile.disabled = supplementButton.disabled = working || !inventory;
  if (!inventory) return;
  const { allyCode, name, source, fetchedAt, roster, mods, inventoryImport, unequippedMods } = inventory;
  input.value = allyCode;
  describeAccount(allyCode);
  element('player').textContent = name ? `${name} · ${allyCode}` : allyCode;
  const observed = roster.reduce((total, unit) => total + (unit.equippedMods?.length ?? 0), 0);
  element('equipped').textContent = mods == null ? `≥${format.format(observed)}` : format.format(mods);
  element('unequipped').textContent = format.format(unequippedMods?.length ?? 0);
  element('units').textContent = format.format(roster.length);
  element('profile-source').textContent = `Equipped snapshot · ${source} · ${new Date(fetchedAt).toLocaleString()}`;
  element('import-source').textContent = inventoryImport
    ? `User-supplied inventory · Captured ${new Date(inventoryImport.capturedAt).toLocaleString()} · Imported ${new Date(inventoryImport.importedAt).toLocaleString()}`
    : 'Add an unequipped-mod supplement to include mods from your inventory.';
}

function persist(next) {
  saveInventory(localStorage, next);
  show(next);
  try { localStorage.setItem(storageKey, next.allyCode); } catch {}
  const url = new URL(location.href);
  url.searchParams.set('allyCode', next.allyCode);
  history.replaceState(null, '', url);
}

async function run(event, message, action) {
  event.preventDefault();
  if (working) return;
  working = true;
  const controls = [...document.querySelectorAll('form input, form button'), exportButton, removeButton];
  const previous = controls.map(control => control.disabled);
  for (const control of controls) control.disabled = true;
  status.textContent = message;
  try {
    await action();
  } catch (error) {
    status.textContent = error.name === 'QuotaExceededError'
      ? 'This browser has no space for the inventory. Export any saved entries before freeing storage and retrying.'
      : error.message;
  } finally {
    controls.forEach((control, index) => { control.disabled = previous[index]; });
    working = false;
    supplementFile.disabled = supplementButton.disabled = !inventory;
  }
}

load.addEventListener('submit', event => {
  const allyCode = input.value.replace(/[\s-]/g, '');
  run(event, 'Loading equipped mods from Comlink…', async () => {
    if (!allyCodePattern.test(allyCode)) throw new Error('Enter nine digits from 1 to 9.');
    const [snapshot, catalog] = await Promise.all([
      get(`/api/player?allyCode=${allyCode}`),
      getCatalog().catch(() => null),
    ]);
    const live = validatePlayerSnapshot(snapshot, catalog);
    let existing;
    try { existing = readInventory(localStorage, allyCode); } catch {}
    if (existing?.inventoryScope === 'equipped-plus-imported') {
      try {
        persist(mergeStoredInventory(live, existing, catalog));
        status.textContent = 'Refreshed the equipped snapshot and added your saved supplement.';
      } catch (error) {
        show(live, true);
        status.textContent = `Loaded the live equipped snapshot. The previously saved inventory is still in this browser. ${error.message}`;
      }
      return;
    }
    persist(live);
    status.textContent = 'Loaded and saved the live equipped snapshot.';
  });
});

playerImport.addEventListener('submit', event => {
  run(event, 'Checking the player snapshot…', async () => {
    const snapshot = await readFile(element('player-file'));
    let existing;
    try { existing = readInventory(localStorage, snapshot?.allyCode); } catch {}
    const catalog = await getCatalog().catch(() => null);
    const base = validatePlayerSnapshot(snapshot, catalog);
    const stored = snapshot.inventoryScope === 'equipped-plus-imported' ? snapshot : existing;
    persist(mergeStoredInventory(base, stored, catalog));
    playerImport.reset();
    status.textContent = 'Player snapshot validated and saved in this browser.';
  });
});

supplementImport.addEventListener('submit', event => {
  run(event, 'Checking unequipped mods against Comlink definitions…', async () => {
    if (!inventory) throw new Error('Load or import an equipped snapshot first.');
    const [supplement, catalog] = await Promise.all([readFile(supplementFile), getCatalog()]);
    persist(mergeInventory(inventory, supplement, catalog));
    supplementImport.reset();
    status.textContent = `Validated and saved ${format.format(inventory.unequippedMods.length)} imported unequipped mods.`;
  });
});

removeButton.addEventListener('click', event => {
  run(event, 'Removing the unequipped supplement…', () => {
    persist(validatePlayerSnapshot(inventory));
    status.textContent = 'Removed imported mods and kept the equipped snapshot.';
  });
});

exportButton.addEventListener('click', () => {
  if (!inventory) return;
  const value = JSON.stringify(inventory, null, 2);
  const url = URL.createObjectURL(new Blob([value], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `swgoh-inventory-${inventory.allyCode}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const urlCode = new URLSearchParams(location.search).get('allyCode');
let savedCode;
try { savedCode = localStorage.getItem(storageKey); } catch {}
input.value = [urlCode, savedCode, '578459869'].find(code => allyCodePattern.test(code ?? ''));
describeAccount(input.value);
try {
  const saved = readInventory(localStorage, input.value);
  if (saved) {
    show(saved);
    status.textContent = 'Loaded the inventory saved in this browser.';
  }
} catch (error) {
  status.textContent = `Could not reopen the saved inventory. ${error.message}`;
}
if (!inventory) load.requestSubmit();
