export function abilityProgress(definition, observedSkills) {
  let currentLevel = null;
  if (Array.isArray(observedSkills)) {
    const observations = observedSkills.filter(entry => entry?.id === definition.id);
    if (!observations.length) currentLevel = 1;
    else if (observations.length === 1) {
      const tier = observations[0].tier;
      if (Number.isInteger(tier) && tier >= 0 && tier + 2 <= definition.maxLevel) currentLevel = tier + 2;
    }
  }
  return {
    currentLevel,
    missingLevels: currentLevel === null ? null : definition.maxLevel - currentLevel,
    upgrades: definition.upgrades.map(upgrade => ({
      ...upgrade,
      acquired: currentLevel === null ? null : currentLevel >= upgrade.level,
    })),
  };
}
