const MOD_SLOTS = new Set([2, 3, 4, 5, 6, 7]);

export function buildMoveChecklist({ roster, catalog, assignments, unequippedMods = [], lockedUnits = [] }) {
  const definitions = new Map(catalog.definitions.map(definition => [definition.id, definition]));
  const units = new Map();
  const mods = new Map();
  const seenModIds = new Set();
  const locks = new Set(lockedUnits);

  function register(mod, ownerId) {
    if (typeof mod?.id !== 'string' || !mod.id) return null;
    if (seenModIds.has(mod.id)) throw new Error(`Duplicate mod ID in the inventory: ${mod.id}.`);
    seenModIds.add(mod.id);
    const definition = definitions.get(mod.definitionId);
    if (!MOD_SLOTS.has(definition?.slot) || !Number.isInteger(definition.rarity) ||
        definition.rarity < 1 || definition.rarity > 6) return null;
    const record = {
      modId: mod.id, definitionId: mod.definitionId, slot: definition.slot,
      setId: definition.setId ?? null, rarity: definition.rarity, level: mod.level ?? null,
      primary: mod.primary ?? null, secondaries: mod.secondaries ?? null, ownerId,
    };
    mods.set(record.modId, record);
    return record;
  }

  for (const unit of roster) {
    const occupied = new Map();
    let complete = Array.isArray(unit.equippedMods);
    if (typeof unit.id !== 'string' || !unit.id) continue;
    if (units.has(unit.id)) throw new Error(`Duplicate character ID in the roster: ${unit.id}.`);
    for (const mod of unit.equippedMods ?? []) {
      const record = register(mod, unit.id);
      if (!record || occupied.has(record.slot)) complete = false;
      else occupied.set(record.slot, record.modId);
    }
    units.set(unit.id, { unit, occupied, complete });
  }
  for (const mod of unequippedMods) register(mod, null);

  function verifyOwner(ownerId, mod) {
    if (ownerId === null) return;
    const state = units.get(ownerId);
    if (!state?.complete) throw new Error(`Cannot plan moves for ${ownerId}: equipment unavailable or ambiguous.`);
    if (locks.has(ownerId)) throw new Error(`Cannot change a mod on locked character ${ownerId}.`);
    if (state.unit.combatType === 2 || (state.unit.level != null && state.unit.level < 50)) {
      throw new Error(`${ownerId} cannot equip mods.`);
    }
    if (mod.rarity === 6 && !(state.unit.gear >= 12)) {
      throw new Error(`${ownerId} needs Gear XII or higher to equip or restore this six-dot mod.`);
    }
  }

  const targetSlots = new Map();
  const finalOwners = new Map();
  const displaced = new Set();
  for (const { unitId, slots } of assignments) {
    const target = units.get(unitId);
    if (!target?.complete) throw new Error(`Cannot plan moves for ${unitId}: equipment unavailable or ambiguous.`);
    if (!targetSlots.has(unitId)) targetSlots.set(unitId, new Set());
    const occupiedTargets = targetSlots.get(unitId);
    for (const proposed of slots) {
      const { modId, slot } = proposed;
      const mod = mods.get(modId);
      if (!mod) throw new Error(`Mod ${modId} is missing or has no usable definition.`);
      if (mod.slot !== slot) throw new Error(`Mod ${modId} belongs in a different slot.`);
      if (finalOwners.has(modId)) throw new Error(`Mod ${modId} was assigned more than once.`);
      if (occupiedTargets.has(slot)) throw new Error(`Slot ${slot} on ${unitId} was assigned more than once.`);
      if (Object.hasOwn(proposed, 'originalOwnerId') && proposed.originalOwnerId !== mod.ownerId) {
        throw new Error(`The original owner of mod ${modId} changed.`);
      }
      const previousModId = target.occupied.get(slot) ?? null;
      if (Object.hasOwn(proposed, 'previousModId') && proposed.previousModId !== previousModId) {
        throw new Error(`The original slot changed on ${unitId}.`);
      }
      occupiedTargets.add(slot);
      finalOwners.set(modId, unitId);
      if (previousModId) displaced.add(previousModId);
    }
  }
  for (const modId of displaced) {
    if (!finalOwners.has(modId)) finalOwners.set(modId, null);
  }

  const pending = new Set();
  for (const [modId, toUnitId] of finalOwners) {
    const mod = mods.get(modId);
    if (mod.ownerId === toUnitId) continue;
    // Both endpoints must be eligible for the apply and restore paths.
    verifyOwner(mod.ownerId, mod);
    verifyOwner(toUnitId, mod);
    pending.add(modId);
  }

  const applyChecklist = [];
  function move(modId, toUnitId) {
    const { ownerId: fromUnitId, ...details } = mods.get(modId);
    if (fromUnitId !== null) units.get(fromUnitId).occupied.delete(details.slot);
    if (toUnitId !== null) units.get(toUnitId).occupied.set(details.slot, modId);
    mods.get(modId).ownerId = toUnitId;
    applyChecklist.push({ ...details, fromUnitId, toUnitId });
    if (finalOwners.get(modId) === toUnitId) pending.delete(modId);
  }

  while (pending.size) {
    let ready;
    let release;
    for (const modId of pending) {
      const { slot, ownerId } = mods.get(modId);
      const destination = finalOwners.get(modId);
      if (destination === null) {
        release ??= modId;
      } else if (!units.get(destination).occupied.has(slot)) {
        ready ??= modId;
        if (ownerId === null) {
          ready = modId;
          break;
        }
      }
    }
    if (ready) {
      move(ready, finalOwners.get(ready));
    } else if (release) {
      move(release, null);
    } else {
      // No final destination is open. Staging an equipped mod breaks the cycle.
      const cycleMod = [...pending].find(modId => mods.get(modId).ownerId !== null);
      if (!cycleMod) throw new Error('The proposed moves cannot be completed from the original equipment.');
      move(cycleMod, null);
    }
  }

  const restoreChecklist = applyChecklist.slice().reverse().map(({ fromUnitId, toUnitId, ...details }) => ({
    ...details, fromUnitId: toUnitId, toUnitId: fromUnitId,
  }));
  return {
    applyChecklist, restoreChecklist,
    extraInventorySlots: peakInventoryIncrease(applyChecklist),
    restoreExtraInventorySlots: peakInventoryIncrease(restoreChecklist),
  };
}

function peakInventoryIncrease(steps) {
  let peak = 0;
  let additional = 0;
  for (const { fromUnitId, toUnitId } of steps) {
    additional += Number(toUnitId === null) - Number(fromUnitId === null);
    peak = Math.max(peak, additional);
  }
  return peak;
}
