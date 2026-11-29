const slots = ['square', 'arrow', 'diamond', 'triangle', 'circle', 'cross'];
const sets = new Map([
  ['health', '1'], ['offense', '2'], ['defense', '3'], ['speed', '4'],
  ['critical chance', '5'], ['critical damage', '6'], ['potency', '7'], ['tenacity', '8'],
]);
const stats = new Map([
  ['health', 1], ['speed', 5], ['critical damage', 16], ['potency', 17], ['tenacity', 18],
  ['protection', 28], ['offense', 41], ['defense', 42], ['offense %', 48], ['defense %', 49],
  ['accuracy', 52], ['critical chance', 53], ['critical avoidance', 54], ['health %', 55], ['protection %', 56],
]);
const percentageStats = new Set([16, 17, 18, 52, 53, 54]);

const normalize = name => name.trim().toLowerCase().replace(/\s+(percentage|percent)$/, ' %')
  .replace(/\s*%$/, ' %').replace(/\s+/g, ' ');

function statId(name) {
  const label = normalize(name);
  const base = label.endsWith(' %') ? stats.get(label.slice(0, -2)) : undefined;
  const id = stats.get(label) ?? (percentageStats.has(base) ? base : undefined);
  if (id == null) throw new Error(`The profile uses an unknown stat label: ${name}.`);
  return id;
}

export function evidenceRecordKey(record) {
  return JSON.stringify([record.unitId, record.label, record.mode, record.season, record.cohort.label,
    record.cohort.league, record.observedAt]);
}

export function evidenceObjective(record, catalog) {
  const sizes = new Map(catalog.sets.map(set => [set.id, set.requiredPieces]));
  const counts = new Map();
  for (const { name, pieces } of record.sets) {
    const id = sets.get(normalize(name));
    const size = sizes.get(id);
    if (!size || !Number.isInteger(pieces) || pieces < size || pieces % size !== 0) {
      throw new Error(`The profile's ${name} set does not match a complete in-game set.`);
    }
    counts.set(id, (counts.get(id) ?? 0) + pieces);
  }
  if ([...counts.values()].reduce((total, value) => total + value, 0) > 6) {
    throw new Error('The imported sets use more than six mod slots.');
  }
  const bySlot = new Map();
  for (const { slot, stat } of record.primaries) {
    const index = slots.indexOf(slot);
    if (index === -1) throw new Error(`The profile uses an unknown mod slot: ${slot}.`);
    const slotId = index + 2;
    if (!bySlot.has(slotId)) bySlot.set(slotId, new Set());
    bySlot.get(slotId).add(statId(stat));
  }
  const secondaries = [...new Set(record.secondaries.map(statId))];
  if (!counts.size && !bySlot.size && !secondaries.length) {
    throw new Error('The profile has no mod sets, primaries, or secondary priorities to optimize.');
  }
  return {
    sets: [...counts].map(([modSetId, pieces]) => ({ modSetId, quantity: pieces / sizes.get(modSetId) })),
    primaries: [...bySlot].map(([slot, ids]) => ({ slot, stat: [...ids] })),
    secondaries,
  };
}
