const allyCodePattern = /^[1-9]{9}$/;
const unitPattern = /^[A-Z0-9_-]{1,128}$/;
const maximumHistory = 24;
const storagePrefix = 'swgoh-tracker:progression:v1:';
export const progressionFields = ['stars', 'gear', 'relic', 'level', 'mods'];

function reported(value, limit) {
  return Number.isSafeInteger(value) && value >= 0 && value <= limit ? value : null;
}

function compactUnit(unit) {
  const id = typeof unit?.id === 'string' ? unit.id.split(':')[0] : '';
  if (!unitPattern.test(id)) throw new Error('The roster contains an invalid unit identity.');
  const relicTier = reported(unit.relic, 99);
  const mods = Array.isArray(unit.equippedMods) ? unit.equippedMods.length : unit.mods;
  return [
    id,
    reported(unit.stars, 7),
    reported(unit.gear, 99),
    relicTier == null ? null : Math.max(0, relicTier - 2),
    reported(unit.level, 999),
    reported(mods, 6),
  ];
}

export function captureProgression(snapshot) {
  if (snapshot?.schemaVersion !== 1 || !allyCodePattern.test(snapshot.allyCode ?? '') ||
      !Number.isFinite(Date.parse(snapshot.fetchedAt)) || typeof snapshot.source !== 'string') {
    throw new Error('Comlink returned an unsupported player snapshot.');
  }
  if (!Array.isArray(snapshot.roster) || snapshot.roster.length > 3000) {
    throw new Error('The player snapshot has no usable roster.');
  }
  const units = snapshot.roster.map(compactUnit);
  if (new Set(units.map(row => row[0])).size !== units.length) {
    throw new Error('The roster repeats a base unit ID. No progression capture was saved.');
  }
  return {
    schemaVersion: 1,
    allyCode: snapshot.allyCode,
    fetchedAt: new Date(snapshot.fetchedAt).toISOString(),
    source: snapshot.source,
    name: typeof snapshot.name === 'string' ? snapshot.name.slice(0, 512) : null,
    units,
  };
}

function validateCapture(item, allyCode) {
  if (item?.schemaVersion !== 1 || item.allyCode !== allyCode ||
      !Number.isFinite(Date.parse(item.fetchedAt)) || typeof item.source !== 'string' ||
      !Array.isArray(item.units) || item.units.length > 3000 || !item.units.every(row =>
        Array.isArray(row) && row.length === 6 && typeof row[0] === 'string' && unitPattern.test(row[0]) &&
        row.slice(1).every(value => value === null || reported(value, 999) != null)) ||
      new Set(item.units.map(row => row[0])).size !== item.units.length) {
    throw new Error('The saved progression data is invalid for this account.');
  }
  return item;
}

export function readProgression(storage, allyCode) {
  if (!allyCodePattern.test(allyCode ?? '')) throw new Error('Enter a valid nine-digit ally code.');
  const raw = storage.getItem(storagePrefix + allyCode);
  if (!raw) return [];
  const record = JSON.parse(raw);
  if (record?.schemaVersion !== 1 || !Array.isArray(record.captures) || record.captures.length > maximumHistory) {
    throw new Error('The saved progression history has an unsupported format.');
  }
  return record.captures.map(item => validateCapture(item, allyCode));
}

export function saveProgression(storage, capture) {
  const { allyCode, fetchedAt } = capture;
  validateCapture(capture, allyCode);
  const history = readProgression(storage, allyCode).filter(item => item.fetchedAt !== fetchedAt);
  history.push(capture);
  history.sort((first, second) => first.fetchedAt.localeCompare(second.fetchedAt));
  const captures = history.slice(-maximumHistory);
  storage.setItem(storagePrefix + allyCode, JSON.stringify({ schemaVersion: 1, captures }));
  return captures;
}

export function describeCapture(capture) {
  let equippedMods = 0;
  let missingModCounts = 0;
  for (const unit of capture.units) {
    if (unit[5] == null) missingModCounts++;
    else equippedMods += unit[5];
  }
  return { units: capture.units.length, equippedMods, missingModCounts };
}

export function compareProgression(previous, current) {
  if (previous.allyCode !== current.allyCode) throw new Error('Compare snapshots from the same account.');
  const older = new Map(previous.units.map(unit => [unit[0], unit]));
  const newer = new Map(current.units.map(unit => [unit[0], unit]));
  const rows = [];
  const summary = { appeared: 0, absent: 0, upgraded: 0, changedMods: 0, unknownUnits: 0, comparedUnits: 0 };
  for (const [id, next] of newer) {
    const before = older.get(id);
    if (!before) {
      summary.appeared++;
      rows.push({ id, kind: 'appeared', changes: [], unknownFields: [] });
      continue;
    }
    summary.comparedUnits++;
    const changes = [];
    const unknownFields = [];
    for (const [index, field] of progressionFields.entries()) {
      const from = before[index + 1];
      const to = next[index + 1];
      if (from == null || to == null) unknownFields.push(field);
      else if (from !== to) changes.push({ field, from, to });
    }
    if (unknownFields.length) summary.unknownUnits++;
    if (changes.some(change => change.field !== 'mods' && change.to > change.from)) summary.upgraded++;
    if (changes.some(change => change.field === 'mods')) summary.changedMods++;
    if (changes.length || unknownFields.length) {
      rows.push({ id, kind: changes.length ? 'changed' : 'unknown', changes, unknownFields });
    }
  }
  for (const id of older.keys()) {
    if (newer.has(id)) continue;
    summary.absent++;
    rows.push({ id, kind: 'absent', changes: [], unknownFields: [] });
  }
  return { rows, summary };
}
