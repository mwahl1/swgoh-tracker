import { recommendMods } from '/optimize.js';
import { mergeStoredInventory, readInventory } from '/inventory-data.js';

const element = id => document.getElementById(id);
const slots = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const status = element('status');
const form = element('optimizer');
const dropdown = element('target');
const plan = element('plan');
const params = new URLSearchParams(location.search);
let savedCode;
try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
const allyCode = [params.get('allyCode'), savedCode, '578459869'].find(value => /^[1-9]{9}$/.test(value ?? ''));
element('back').href = `/?allyCode=${allyCode}`;
element('manual-plan').href = `/loadouts?allyCode=${allyCode}`;

async function read(path) {
  const response = await fetch(path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

try {
  const [player, catalog, builds] = await Promise.all([
    read(`/api/player?allyCode=${allyCode}`), read('/api/mod-definitions'), read('/api/character-builds'),
  ]);
  if (!Array.isArray(player.roster)) throw new Error('Comlink did not include a roster.');
  let inventory = player;
  let inventoryNotice = '';
  try {
    inventory = mergeStoredInventory(player, readInventory(localStorage, allyCode), catalog);
  } catch (error) {
    inventoryNotice = ` · Imported inventory skipped. ${error.message}`;
  }
  if (catalog.version !== builds.version) throw new Error('Comlink catalogs have different game versions. Retry after they refresh.');
  const byId = new Map(builds.characters.map(character => [character.id, character]));
  const name = id => id === null ? 'Unequipped inventory' : byId.get(id?.split(':')[0])?.name ?? id ?? 'Unavailable';
  const unequipped = inventory.unequippedMods ?? [];
  const startingPool = unequipped.length ? [...player.roster, { id: null, equippedMods: unequipped }] : player.roster;
  const eligible = (player.roster ?? []).flatMap(unit => {
    const character = byId.get(unit.id?.split(':')[0]);
    const build = character?.profiles.findLast(profile => profile.minimumGearTier <= unit.gear);
    return build && unit.level >= 50 ? [{ unit, build, name: character.name }] : [];
  }).sort((first, second) => first.name.localeCompare(second.name));
  const describe = entry => entry
    ? `${entry.mod.definitionId} · ${entry.definition.rarity} dots · Level ${entry.mod.level ?? 'unavailable'}`
    : 'Empty or unavailable';
  status.textContent = `${player.name ?? allyCode} · ${player.mods ?? 'Unknown number of'} equipped mods · ${unequipped.length} imported unequipped · Comlink game data ${catalog.version}${catalog.stale || builds.stale ? ' · Cached definitions' : ''}${inventoryNotice}`;
  if (!eligible.length) throw new Error('No eligible characters with game build recommendations are available.');
  dropdown.replaceChildren(...eligible.map((entry, index) => new Option(entry.name, index)));
  form.hidden = false;

  form.addEventListener('submit', event => {
    event.preventDefault();
    plan.hidden = true;
    const { unit, build } = eligible[Number(dropdown.value)];
    const result = recommendMods({
      target: unit, roster: startingPool, catalog, build, protectOwners: element('protect').checked,
    });
    if (!result) {
      element('summary').textContent = 'The available equipped mods cannot fill all six slots for this character with the current settings.';
      element('moves').replaceChildren();
      element('donors').textContent = '';
    } else {
      const { currentScore, score } = result;
      element('summary').textContent = `Current → proposed: recommended set pieces ${currentScore.recommendedSetPieces} → ${score.recommendedSetPieces}/6 · primary matches ${currentScore.recommendedPrimaries} → ${score.recommendedPrimaries}/6 · secondary priority points ${currentScore.secondaryPriorityPoints} → ${score.secondaryPriorityPoints}`;
      const donors = new Map();
      element('moves').replaceChildren(...result.slots.map(({ slot, current, proposed }) => {
        const row = document.createElement('tr');
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.textContent = slots[slot - 2];
        row.append(heading);
        const changed = current?.mod.id !== proposed.mod.id;
        row.insertCell().textContent = describe(current);
        row.insertCell().textContent = changed ? describe(proposed) : 'Keep current mod';
        row.insertCell().textContent = name(proposed.owner);
        if (proposed.owner !== null && proposed.owner !== unit.id) donors.set(proposed.owner, (donors.get(proposed.owner) ?? 0) + 1);
        return row;
      }));
      element('donors').textContent = donors.size
        ? `Slots left open on donors · ${[...donors].map(([id, count]) => `${name(id)} (${count})`).join(', ')}`
        : 'This plan takes no mods from other characters.';
    }
    plan.hidden = false;
  });
  form.addEventListener('change', () => { plan.hidden = true; });
} catch (error) {
  status.textContent = error.message;
}
