import { evaluateRaid, raidDefinitions } from './raid-planner.js';

const progressionFields = ['stars', 'gear', 'relic'];
const baseId = id => typeof id === 'string' ? id.split(':', 1)[0] : null;

function abilityToEnter(unit) {
  return {
    stars: Number.isFinite(unit?.stars) ? unit.stars : null,
    gear: Number.isFinite(unit?.gear) ? unit.gear : null,
    relic: Number.isFinite(unit?.relic) ? Math.max(0, unit.relic - 2) : null,
  };
}

function improvementFor(id, unit, tier) {
  const before = abilityToEnter(unit);
  const target = {};
  const changes = [];
  for (const field of progressionFields) {
    target[field] = Math.max(before[field] ?? 0, tier[field]);
    if (tier[field] > (before[field] ?? 0)) {
      changes.push({ field, from: before[field], to: tier[field] });
    }
  }
  return { id, unlock: !unit, before, target, changes };
}

function lineupKey(name, lineup) {
  return JSON.stringify([name, lineup]);
}

export function rankRaidUpgrades(roster, options = {}, evaluation = evaluateRaid(roster, options)) {
  const raid = options.raid ?? raidDefinitions[0];
  const rosterIndices = new Map(roster.map((unit, index) => [baseId(unit.id), index]));
  const candidates = new Map();
  const previousTiers = new Map();
  for (const group of evaluation.groups) {
    for (const variant of group.variants) {
      previousTiers.set(lineupKey(group.name, variant.lineup), variant.highest);
      const blocked = new Set(variant.gaps.map(gap => gap.id));
      if (!variant.next || blocked.size !== 1) continue;
      const [id] = blocked;
      if (!options.includeEraUnits && raid.eraGated?.has(id)) continue;
      const change = improvementFor(id, roster[rosterIndices.get(id)], variant.next);
      const key = JSON.stringify([id, change.target]);
      candidates.set(key, change);
    }
  }

  const upgrades = [];
  for (const change of candidates.values()) {
    const index = rosterIndices.get(change.id);
    const simulated = roster.slice();
    const { stars, gear, relic } = change.target;
    const member = { id: change.id, ...roster[index], stars, gear, relic: relic + 2 };
    if (index === undefined) simulated.push(member);
    else simulated[index] = member;
    const improved = evaluateRaid(simulated, options);
    const delta = improved.ceiling - evaluation.ceiling;
    if (delta <= 0) continue;
    const affectedAttempts = improved.attempts.flatMap(attempt => {
      const previous = previousTiers.get(lineupKey(attempt.name, attempt.lineup));
      const cap = attempt.highest.cap;
      if (!attempt.lineup.includes(change.id) || cap <= (previous?.cap ?? 0)) return [];
      return [{
        name: attempt.name,
        lineup: attempt.lineup,
        tier: attempt.highest.tier,
        cap,
        previousTier: previous?.tier ?? null,
        previousCap: previous?.cap ?? 0,
      }];
    });
    upgrades.push({
      ...change, baselineCeiling: evaluation.ceiling, upgradedCeiling: improved.ceiling,
      delta, affectedAttempts, hypothetical: true,
    });
  }
  return upgrades.sort((a, b) => b.delta - a.delta || a.id.localeCompare(b.id));
}
