const SLOTS = [2, 3, 4, 5, 6, 7];

export function recommendMods({ target, roster, catalog, build, protectOwners = false }) {
  const definitions = new Map(catalog.definitions.map(mod => [mod.id, mod]));
  const requiredPieces = new Map(catalog.sets.map(set => [set.id, set.requiredPieces]));
  const primaryBySlot = new Map(build.primaries.map(item => [item.slot, new Set(item.stat)]));
  const required = new Map(build.sets.map(set => [set.modSetId, set.quantity]));
  const bySlot = new Map(SLOTS.map(slot => [slot, new Map()]));
  const current = new Map();
  for (const owner of roster) {
    if (protectOwners && owner.id !== null && owner.id !== target.id) continue;
    for (const mod of owner.equippedMods ?? []) {
      const definition = definitions.get(mod.definitionId);
      const choices = bySlot.get(definition?.slot);
      if (!choices || !mod.id || !requiredPieces.has(definition.setId)) continue;
      if (definition.rarity >= 6 && target.gear < 12) continue;
      const matchingPrimary = Number(primaryBySlot.get(definition.slot)?.has(mod.primary?.statId) ?? false);
      const priorities = new Set((mod.secondaries ?? []).map(stat => stat?.statId));
      const secondaryMatches = build.secondaries.reduce((score, stat, index) =>
        score + (priorities.has(stat) ? build.secondaries.length - index : 0), 0);
      const retained = Number(owner.id === target.id);
      const candidate = { mod, owner: owner.id, definition, matchingPrimary, secondaryMatches, retained };
      if (retained) current.set(definition.slot, candidate);
      // Non-recommended sets have the same effect on the objective.
      const group = required.has(definition.setId) ? definition.setId : null;
      const previous = choices.get(group);
      if (!previous || compare([matchingPrimary, secondaryMatches, retained],
        [previous.matchingPrimary, previous.secondaryMatches, previous.retained]) > 0) {
        choices.set(group, candidate);
      }
    }
  }

  const slots = SLOTS.map(slot => [...bySlot.get(slot).values()]);
  if (slots.some(choices => !choices.length)) return null;
  const chosen = [];
  const counts = new Map();
  let best;
  let bestScore;

  function setPiecesFor(setCounts) {
    let setPieces = 0;
    for (const [set, amount] of required) {
      const size = requiredPieces.get(set);
      if (size) setPieces += Math.min(amount, Math.floor((setCounts.get(set) ?? 0) / size)) * size;
    }
    return setPieces;
  }

  function search(slot, primaries, secondaries, retained) {
    if (slot === slots.length) {
      const score = [setPiecesFor(counts), primaries, secondaries, retained];
      if (!bestScore || compare(score, bestScore) > 0) {
        bestScore = score;
        best = chosen.slice();
      }
      return;
    }
    for (const mod of slots[slot]) {
      const id = mod.definition.setId;
      const count = counts.get(id) ?? 0;
      counts.set(id, count + 1);
      chosen.push(mod);
      search(slot + 1, primaries + mod.matchingPrimary, secondaries + mod.secondaryMatches, retained + mod.retained);
      chosen.pop();
      counts.set(id, count);
    }
  }

  search(0, 0, 0, 0);
  const currentCounts = new Map();
  let currentPrimaries = 0;
  let currentSecondaries = 0;
  for (const mod of current.values()) {
    const id = mod.definition.setId;
    currentCounts.set(id, (currentCounts.get(id) ?? 0) + 1);
    currentPrimaries += mod.matchingPrimary;
    currentSecondaries += mod.secondaryMatches;
  }
  return {
    currentScore: {
      recommendedSetPieces: setPiecesFor(currentCounts),
      recommendedPrimaries: currentPrimaries,
      secondaryPriorityPoints: currentSecondaries,
    },
    score: { recommendedSetPieces: bestScore[0], recommendedPrimaries: bestScore[1], secondaryPriorityPoints: bestScore[2] },
    slots: SLOTS.map((slot, index) => ({ slot, current: current.get(slot) ?? null, proposed: best[index] })),
  };
}

function compare(left, right) {
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}
