const allyCodePattern = /^[1-9]{9}$/;
const instanceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const unitIdPattern = /^[A-Z0-9_:-]{1,128}$/;
const definitionPattern = /^\d{1,12}$/;
const decimalPattern = /^\d{1,24}$/;
const modStatIds = new Set([1, 5, 16, 17, 18, 28, 41, 42, 48, 49, 52, 53, 54, 55, 56]);
const keyPrefix = 'swgoh-tracker:inventory:v1:';
const maximumMods = 6000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value, minimum, maximum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function parseTimestamp(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) {
    throw new Error(`${label} must be an ISO UTC timestamp.`);
  }
  const time = new Date(value);
  if (!Number.isFinite(time.getTime()) || time.toISOString().replace('.000Z', 'Z') !== value.replace('.000Z', 'Z')) {
    throw new Error(`${label} must be a valid date.`);
  }
  return value;
}

function normalizeStat(stat, label) {
  if (!isRecord(stat) || !integer(stat.statId, 1, 999) ||
      typeof stat.value !== 'string' || !decimalPattern.test(stat.value) || !Number.isSafeInteger(Number(stat.value)) ||
      stat.rolls != null && !integer(stat.rolls, 0, 32)) {
    throw new Error(`${label} contains invalid stat fields.`);
  }
  return { statId: stat.statId, value: stat.value, ...(stat.rolls == null ? {} : { rolls: stat.rolls }) };
}

function normalizeMod(mod, definitions, label, requireStats = false) {
  if (!isRecord(mod) || typeof mod.id !== 'string' || !instanceIdPattern.test(mod.id)) {
    throw new Error(`${label} needs a valid mod instance ID.`);
  }
  if (typeof mod.definitionId !== 'string' || !definitionPattern.test(mod.definitionId) ||
      definitions && !definitions.has(mod.definitionId)) {
    throw new Error(`${label} has an unknown mod definition ID.`);
  }
  if (!integer(mod.level, 1, 15)) throw new Error(`${label} needs a mod level from 1 to 15.`);
  if (!integer(mod.tier, 1, 5)) throw new Error(`${label} needs a mod tier from 1 to 5.`);
  if ((requireStats || mod.secondaries != null) &&
      (!Array.isArray(mod.secondaries) || mod.secondaries.length > 4)) {
    throw new Error(`${label} needs an array of up to four secondary stats.`);
  }
  const primary = requireStats || mod.primary != null ? normalizeStat(mod.primary, label) : null;
  const secondaries = mod.secondaries?.map(stat => normalizeStat(stat, label)) ?? null;
  if (requireStats && [primary, ...secondaries].some(stat => !modStatIds.has(stat.statId))) {
    throw new Error(`${label} contains an unknown mod stat ID.`);
  }
  if (secondaries && new Set(secondaries.map(stat => stat.statId)).size !== secondaries.length) {
    throw new Error(`${label} repeats a secondary stat ID.`);
  }
  let levelCost = null;
  if (mod.levelCost != null) {
    if (!isRecord(mod.levelCost) || !integer(mod.levelCost.currency, 0, 999) ||
        typeof mod.levelCost.quantity !== 'string' || !decimalPattern.test(mod.levelCost.quantity)) {
      throw new Error(`${label} contains an invalid level cost.`);
    }
    levelCost = { currency: mod.levelCost.currency, quantity: mod.levelCost.quantity };
  }
  return { id: mod.id, definitionId: mod.definitionId, level: mod.level, tier: mod.tier, levelCost, primary, secondaries };
}

function definitionMap(catalog) {
  return Array.isArray(catalog?.definitions) && catalog.definitions.length
    ? new Map(catalog.definitions.map(definition => [definition.id, definition]))
    : null;
}

function optionalCount(value, label) {
  if (value == null) return null;
  if (!integer(value, 0, 10000)) throw new Error(`${label} is invalid.`);
  return value;
}

function optionalText(value, label) {
  if (value == null) return null;
  if (typeof value !== 'string' || value.length > 512) throw new Error(`${label} is invalid.`);
  return value;
}

function normalizeSource(value) {
  if (typeof value !== 'string' || value.length > 512) throw new Error('The equipped snapshot has an invalid source.');
  const source = URL.parse(value);
  if (!source || !['http:', 'https:'].includes(source.protocol) || source.origin !== value) {
    throw new Error('The equipped snapshot source must be an HTTP or HTTPS origin.');
  }
  return source.origin;
}

export function validatePlayerSnapshot(snapshot, catalog) {
  if (!isRecord(snapshot) || snapshot.schemaVersion !== 1 ||
      !['equipped-only', 'equipped-plus-imported'].includes(snapshot.inventoryScope)) {
    throw new Error('Choose a version 1 SWGOH Tracker player snapshot.');
  }
  if (typeof snapshot.allyCode !== 'string' || !allyCodePattern.test(snapshot.allyCode)) {
    throw new Error('The snapshot ally code must contain nine digits from 1 to 9.');
  }
  if (!Array.isArray(snapshot.roster) || snapshot.roster.length > 3000) {
    throw new Error('The equipped snapshot needs a roster array.');
  }
  const definitions = definitionMap(catalog);
  const unitIds = new Set();
  const modIds = new Set();
  const roster = snapshot.roster.map(unit => {
    if (!isRecord(unit) || typeof unit.id !== 'string' || !unitIdPattern.test(unit.id)) {
      throw new Error('The snapshot has an invalid unit ID.');
    }
    if (unitIds.has(unit.id)) throw new Error(`The snapshot repeats unit ${unit.id}.`);
    unitIds.add(unit.id);
    if (unit.equippedMods != null && (!Array.isArray(unit.equippedMods) || unit.equippedMods.length > 6)) {
      throw new Error(`Unit ${unit.id} has an invalid equipped mod array.`);
    }
    const occupied = new Set();
    const equippedMods = unit.equippedMods?.map((entry, index) => {
      const mod = normalizeMod(entry, definitions, `Unit ${unit.id}, mod ${index + 1}`);
      if (modIds.has(mod.id)) throw new Error(`The equipped snapshot contains duplicate mod ID ${mod.id}.`);
      modIds.add(mod.id);
      if (definitions) {
        const slot = definitions.get(mod.definitionId).slot;
        if (occupied.has(slot)) throw new Error(`Unit ${unit.id} has multiple mods in the same slot.`);
        occupied.add(slot);
      }
      return mod;
    }) ?? null;
    return {
      id: unit.id,
      level: optionalCount(unit.level, 'Unit level'),
      stars: optionalCount(unit.stars, 'Unit stars'),
      gear: optionalCount(unit.gear, 'Unit gear'),
      relic: optionalCount(unit.relic, 'Unit relic'),
      equippedMods,
      mods: equippedMods?.length ?? null,
    };
  });
  if (modIds.size > maximumMods) throw new Error('The equipped snapshot contains too many mods.');
  const knownCounts = roster.every(unit => unit.mods != null);
  return {
    schemaVersion: 1,
    allyCode: snapshot.allyCode,
    inventoryScope: 'equipped-only',
    source: normalizeSource(snapshot.source),
    fetchedAt: parseTimestamp(snapshot.fetchedAt, 'Snapshot capture time'),
    name: optionalText(snapshot.name, 'Player name'),
    guild: optionalText(snapshot.guild, 'Guild name'),
    level: optionalCount(snapshot.level, 'Player level'),
    datacrons: optionalCount(snapshot.datacrons, 'Datacron count'),
    roster,
    mods: knownCounts ? modIds.size : null,
  };
}

export function mergeInventory(snapshot, supplement, catalog, importedAt = new Date().toISOString()) {
  const definitions = definitionMap(catalog);
  if (!definitions) throw new Error('The Comlink mod definitions are needed to validate an unequipped-mod supplement.');
  return combineInventory(validatePlayerSnapshot(snapshot, catalog), supplement, definitions, importedAt);
}

function combineInventory(base, supplement, definitions, importedAt) {
  if (!isRecord(supplement) || supplement.schemaVersion !== 1 || supplement.kind !== 'swgoh-tracker-unequipped-mods') {
    throw new Error('Choose a version 1 Tracker unequipped-mod supplement.');
  }
  if (supplement.allyCode !== base.allyCode) {
    throw new Error('The supplement ally code must match the equipped snapshot.');
  }
  if (!Array.isArray(supplement.unequippedMods) || supplement.unequippedMods.length > maximumMods) {
    throw new Error('The supplement needs an unequippedMods array with up to 6,000 entries.');
  }
  const equippedIds = new Set(base.roster.flatMap(unit => (unit.equippedMods ?? []).map(mod => mod.id)));
  const unequippedIds = new Set();
  const unequippedMods = supplement.unequippedMods.map((entry, index) => {
    const mod = normalizeMod(entry, definitions, `Unequipped mod ${index + 1}`, true);
    if (unequippedIds.has(mod.id)) throw new Error(`The supplement contains duplicate mod ID ${mod.id}.`);
    if (equippedIds.has(mod.id)) throw new Error(`Mod ${mod.id} is already equipped in this snapshot. Refresh the supplement and try again.`);
    unequippedIds.add(mod.id);
    return mod;
  });
  return {
    ...base,
    inventoryScope: 'equipped-plus-imported',
    inventoryImport: {
      capturedAt: parseTimestamp(supplement.capturedAt, 'Supplement capture time'),
      importedAt: parseTimestamp(importedAt, 'Import time'),
    },
    unequippedMods,
  };
}

function storedSupplement(inventory) {
  return {
    schemaVersion: inventory.schemaVersion,
    kind: 'swgoh-tracker-unequipped-mods',
    allyCode: inventory.allyCode,
    capturedAt: inventory.inventoryImport?.capturedAt,
    unequippedMods: inventory.unequippedMods,
  };
}

export function mergeStoredInventory(snapshot, inventory, catalog) {
  if (!inventory || inventory.inventoryScope !== 'equipped-plus-imported') return snapshot;
  return mergeInventory(snapshot, storedSupplement(inventory), catalog, inventory.inventoryImport?.importedAt ?? '');
}

export function readInventory(storage, allyCode) {
  if (!allyCodePattern.test(allyCode ?? '')) return null;
  const raw = storage.getItem(keyPrefix + allyCode);
  if (!raw) return null;
  const inventory = JSON.parse(raw);
  if (!isRecord(inventory) || inventory.allyCode !== allyCode || inventory.schemaVersion !== 1) {
    throw new Error('The saved inventory belongs to a different account or format.');
  }
  const base = validatePlayerSnapshot(inventory);
  return inventory.inventoryScope === 'equipped-plus-imported'
    ? combineInventory(base, storedSupplement(inventory), null, inventory.inventoryImport?.importedAt ?? '')
    : base;
}

export function saveInventory(storage, inventory) {
  if (!isRecord(inventory) || typeof inventory.allyCode !== 'string' || !allyCodePattern.test(inventory.allyCode)) {
    throw new Error('The inventory has no valid ally code.');
  }
  storage.setItem(keyPrefix + inventory.allyCode, JSON.stringify(inventory));
}
