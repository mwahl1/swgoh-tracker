const slots = ['Square', 'Arrow', 'Diamond', 'Triangle', 'Circle', 'Cross'];
const codePattern = /^[1-9]{9}$/;

export function getModSpeed(mod) {
  if (!mod.primary || !Array.isArray(mod.secondaries)) return null;
  let speed = 0;
  for (const stat of [mod.primary, ...mod.secondaries]) {
    if (!Number.isInteger(stat?.statId) || stat.statId <= 0) return null;
    if (stat.statId !== 5) continue;
    if (!/^\d+$/.test(String(stat.value))) return null;
    const value = Number(stat.value);
    if (!Number.isSafeInteger(value) || value % 10000 !== 0) return null;
    speed += value / 10000;
  }
  return speed;
}

function shortfall(speeds, gap) {
  return speeds.slice(0, -1).reduce((total, current, index) =>
    total + Math.max(0, gap - (current - speeds[index + 1])), 0);
}

export function planSpeedSwap({ members, roster, catalog, gap }) {
  const indices = new Map(members.map(({ id }, index) => [id, index]));
  if (members.length < 2 || members.length > 5 || indices.size !== members.length ||
      !Number.isSafeInteger(gap) || gap < 1 || gap > 1000 ||
      members.some(({ speed }) => !Number.isSafeInteger(speed) || speed < 1 || speed > 10000)) {
    throw new Error('Select two to five distinct characters and enter valid sheet Speeds and a minimum gap.');
  }
  const rosterById = new Map(roster.map(unit => [unit.id, unit]));
  if (members.some(({ id }) => !(rosterById.get(id)?.level >= 50))) {
    throw new Error('Each selected character must appear in the roster at level 50 or higher.');
  }
  const definitions = new Map(catalog.definitions.map(definition => [definition.id, definition]));
  const groups = new Map();
  for (const unit of rosterById.values()) {
    if (unit.level < 50 || !unit.equippedMods?.length) continue;
    const equipped = unit.equippedMods.map(mod => ({ mod, definition: definitions.get(mod.definitionId) }));
    const occupied = new Set(equipped.map(({ definition }) => definition?.slot));
    if (occupied.has(undefined) || occupied.size !== equipped.length) continue;
    for (const { mod, definition } of equipped) {
      const speed = getModSpeed(mod);
      if (!mod.id || speed == null || !Number.isInteger(mod.level) || mod.level < 1 || mod.level > 15 ||
          !slots[definition.slot - 2] || !definition.setId || !(definition.rarity >= 1 && definition.rarity <= 6)) continue;
      const key = `${definition.slot}:${definition.setId}:${mod.level === 15}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ unit, mod, definition, speed });
    }
  }
  const current = members.map(({ speed }) => speed);
  const initialShortfall = shortfall(current, gap);
  let best = { speeds: current, deficit: initialShortfall, swap: null, pointsMoved: 0 };
  if (!initialShortfall) return { ...best, initialShortfall };
  for (const mods of groups.values()) {
    for (const left of mods) {
      const leftIndex = indices.get(left.unit.id);
      if (leftIndex === undefined) continue;
      for (const right of mods) {
        const rightIndex = indices.get(right.unit.id);
        if (left.unit.id === right.unit.id || left.mod.id === right.mod.id ||
            (rightIndex !== undefined && rightIndex < leftIndex) ||
            (left.definition.rarity === 6 && !(right.unit.gear >= 12)) ||
            (right.definition.rarity === 6 && !(left.unit.gear >= 12))) continue;
        const delta = right.speed - left.speed;
        if (!delta) continue;
        const speeds = current.slice();
        speeds[leftIndex] += delta;
        if (rightIndex !== undefined) speeds[rightIndex] -= delta;
        if (speeds.some(speed => speed < 1)) continue;
        const deficit = shortfall(speeds, gap);
        const pointsMoved = Math.abs(delta);
        if (deficit < best.deficit ||
            (deficit === best.deficit && pointsMoved < best.pointsMoved)) {
          best = { speeds, deficit, swap: { left, right, delta }, pointsMoved };
        }
      }
    }
  }
  return { ...best, initialShortfall };
}

async function startSpeedTuning() {
  const element = id => document.getElementById(id);
  const form = element('tuning-form');
  const rows = element('tuning-rows');
  const status = element('status');
  const inputStatus = element('input-status');
  const results = element('tuning-results');
  const params = new URLSearchParams(location.search);
  let savedCode;
  try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
  const allyCode = [params.get('allyCode'), savedCode, '578459869'].find(code => codePattern.test(code));
  element('back').href = `/?allyCode=${allyCode}`;
  element('manual-plan').href = `/loadouts?allyCode=${allyCode}`;

  async function read(path) {
    const response = await fetch(path);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  try {
    const [player, catalog, characters] = await Promise.all([
      read(`/api/player?allyCode=${allyCode}`),
      read('/api/mod-definitions'),
      read('/api/character-builds').catch(() => null),
    ]);
    if (!Array.isArray(player.roster)) throw new Error('Comlink did not include the player roster.');
    const names = new Map((characters?.characters ?? []).map(character => [character.id, character.name]));
    const name = id => names.get(id.split(':')[0]) ?? id;
    const equipped = player.roster.filter(unit => typeof unit.id === 'string' &&
      unit.level >= 50 && unit.equippedMods?.length).sort((a, b) => name(a.id).localeCompare(name(b.id)));
    if (equipped.length < 2) throw new Error('At least two characters with equipped mods are needed.');
    status.textContent = `${player.name ?? allyCode} · Comlink equipped-mod snapshot${catalog.stale ? ' · Cached mod definitions' : ''}`;
    const maxCharacters = Math.min(5, equipped.length);
    const add = element('add-character');
    const remove = element('remove-character');

    function invalidate() {
      results.hidden = true;
      inputStatus.textContent = '';
      add.disabled = rows.children.length >= maxCharacters;
      remove.disabled = rows.children.length <= 2;
    }

    function appendCharacter() {
      const index = rows.children.length + 1;
      const row = document.createElement('div');
      row.className = 'tuning-row';
      const character = document.createElement('label');
      character.textContent = `Position ${index}`;
      const select = document.createElement('select');
      select.required = true;
      select.append(new Option('Choose character', ''), ...equipped.map(unit => new Option(name(unit.id), unit.id)));
      character.append(select);
      const speed = document.createElement('label');
      speed.textContent = 'Current sheet Speed';
      const input = document.createElement('input');
      input.type = 'number';
      input.min = 1;
      input.max = 10000;
      input.step = 1;
      input.required = true;
      speed.append(input);
      row.append(character, speed);
      rows.append(row);
      invalidate();
      return select;
    }

    appendCharacter();
    appendCharacter();
    add.addEventListener('click', () => appendCharacter().focus());
    remove.addEventListener('click', () => {
      rows.lastElementChild.remove();
      invalidate();
      add.focus();
    });
    form.addEventListener('input', invalidate);
    form.addEventListener('submit', event => {
      event.preventDefault();
      invalidate();
      const members = [...rows.children].map(row => ({
        id: row.querySelector('select').value, speed: row.querySelector('input').valueAsNumber,
      }));
      const gap = element('gap').valueAsNumber;
      try {
        const plan = planSpeedSwap({ members, roster: equipped, catalog, gap });
        let message = 'The current order meets the requested gap.';
        if (plan.deficit && !plan.swap) message = 'No eligible single swap improves the requested gap.';
        if (plan.swap) message = plan.deficit
          ? `Best single swap reduces the total gap shortfall from ${plan.initialShortfall} to ${plan.deficit} Speed.`
          : 'This single swap meets every requested gap.';
        element('tuning-summary').textContent = message;
        element('tuning-breakdown').replaceChildren(...members.map((member, index) => {
          const row = document.createElement('tr');
          const cell = document.createElement('th');
          cell.scope = 'row';
          cell.textContent = name(member.id);
          row.append(cell);
          const adjacent = index === members.length - 1 ? '—' : plan.speeds[index] - plan.speeds[index + 1];
          for (const value of [member.speed, plan.speeds[index], adjacent]) row.insertCell().textContent = value;
          return row;
        }));
        const moves = element('tuning-move');
        moves.replaceChildren();
        if (plan.swap) {
          const { left, right, delta } = plan.swap;
          for (const [from, to, change] of [[left, right, -delta], [right, left, delta]]) {
            const item = document.createElement('li');
            const difference = change > 0 ? `+${change}` : change;
            item.textContent = `Move ${slots[from.definition.slot - 2]} mod ${from.mod.id} (${from.speed} Speed) from ${name(from.unit.id)} to ${name(to.unit.id)}. Receiving character's net change after both moves is ${difference} Speed.`;
            moves.append(item);
          }
        }
        results.hidden = false;
      } catch (error) {
        inputStatus.textContent = error.message;
      }
    });
    form.hidden = false;
  } catch (error) {
    status.textContent = error.message;
  }
}

if (typeof document !== 'undefined') startSpeedTuning();
