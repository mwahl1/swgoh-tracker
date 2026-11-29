const el = id => document.getElementById(id);
const status = el('status');
const slotNames = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const codes = new URLSearchParams(location.search);
let savedCode;
try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
const allyCode = [codes.get('allyCode'), savedCode, '578459869'].find(value => /^[1-9]{9}$/.test(value ?? ''));
el('back').href = `/?allyCode=${allyCode}`;

async function get(path) {
  const response = await fetch(path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function upgradeCandidates(roster, catalog, builds) {
  const characters = new Map(builds.characters.map(unit => [unit.id, unit]));
  const sets = new Map(builds.sets.map(set => [set.id, set.label]));
  const definitions = new Map(catalog.definitions.map(mod => [mod.id, mod]));
  const rows = [];
  for (const unit of roster) {
    const character = characters.get(unit.id?.split(':')[0]);
    const profile = character?.profiles.findLast(build => unit.gear >= build.minimumGearTier);
    for (const mod of unit.equippedMods ?? []) {
      if (!Number.isInteger(mod.level) || mod.level < 1 || mod.level >= 15) continue;
      const definition = definitions.get(mod.definitionId);
      const recommendedPrimary = profile?.primaries.find(primary => primary.slot === definition?.slot);
      const primary = recommendedPrimary && mod.primary?.statId != null
        ? recommendedPrimary.stat.includes(mod.primary.statId) : null;
      const set = profile && definition ? profile.sets.some(set => set.modSetId === definition.setId) : null;
      const secondaries = profile && mod.secondaries
        ? new Set(mod.secondaries.filter(stat => profile.secondaries.includes(stat?.statId)).map(stat => stat.statId)).size
        : null;
      const fit = Number(primary === true) + Number(set === true);
      rows.push({
        owner: character?.name ?? unit.id, mod, definition, setName: sets.get(definition?.setId), primary, set, secondaries, fit,
        nextMilestone: [3, 6, 9, 12].find(level => level > mod.level) ?? null,
      });
    }
  }
  return rows.sort((a, b) => b.fit - a.fit || (b.secondaries ?? -1) - (a.secondaries ?? -1) ||
    (b.definition?.rarity ?? 0) - (a.definition?.rarity ?? 0) || b.mod.level - a.mod.level);
}

try {
  const [player, catalog, builds] = await Promise.all([
    get(`/api/player?allyCode=${allyCode}`), get('/api/mod-definitions'), get('/api/character-builds'),
  ]);
  if (!Array.isArray(player.roster)) throw new Error('Comlink did not return a roster.');
  if (catalog.version !== builds.version) throw new Error('Comlink catalogs have different game versions. Retry after they refresh.');
  const rows = upgradeCandidates(player.roster, catalog, builds);
  const formatter = new Intl.NumberFormat();
  const reportMatch = match => match == null ? 'unknown' : match ? 'recommended' : 'outside guidance';
  const owner = el('owner');
  const fitOnly = el('fit-only');
  function render() {
    const query = owner.value.trim().toLowerCase();
    const candidates = rows.filter(row => (!fitOnly.checked || row.fit === 2) &&
      row.owner?.toLowerCase().includes(query));
    el('matches').textContent = `${formatter.format(candidates.length)} candidates${candidates.length > 80 ? ' · top 80 shown' : ''}`;
    el('candidates').replaceChildren(...candidates.slice(0, 80).map(row => {
      const element = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = row.owner;
      element.append(label);
      const slot = slotNames[row.definition?.slot - 2];
      const mod = [slot, row.setName, row.definition ? `${row.definition.rarity} dots` : row.mod.definitionId].filter(Boolean).join(' · ');
      const cost = row.mod.levelCost;
      const quantity = cost?.quantity && /^\d+$/.test(cost.quantity) ? formatter.format(BigInt(cost.quantity)) : 'Unavailable';
      for (const value of [
        mod, row.mod.level,
        `Set ${reportMatch(row.set)} · Primary ${reportMatch(row.primary)} · ${row.secondaries ?? 'unknown'} preferred secondaries`,
        row.nextMilestone ? `Level ${row.nextMilestone}` : 'Primary gains only',
        cost?.currency === 1 && quantity !== 'Unavailable' ? `${quantity} credits` : 'Unavailable',
      ]) element.insertCell().textContent = value;
      return element;
    }));
  }
  owner.addEventListener('input', render);
  fitOnly.addEventListener('change', render);
  status.textContent = `${player.name ?? allyCode} · Equipped mod snapshot · Comlink game data ${catalog.version}${catalog.stale || builds.stale ? ' · Cached definitions' : ''}`;
  render();
  el('advisor').hidden = false;
} catch (error) {
  status.textContent = error.message;
}
