import { abilityProgress } from './ability-progress.js';

export function setupAbilityView(allyCode) {
  const section = document.getElementById('build-abilities');
  const status = document.getElementById('ability-status');
  const rows = document.getElementById('ability-rows');
  let storedCode;
  try { storedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
  const code = [allyCode, storedCode, '578459869'].find(value => /^[1-9]{9}$/.test(value ?? ''));
  let selected;
  let data;
  let token = 0;

  async function read(path) {
    const response = await fetch(path);
    const value = await response.json();
    if (!response.ok) throw new Error(value.error);
    return value;
  }

  async function render() {
    const request = ++token;
    rows.replaceChildren();
    if (!section.open || !selected?.skillIds?.length) return;
    status.textContent = 'Loading ability definitions and player progression…';
    data ??= Promise.all([read('/api/abilities'), read(`/api/player?allyCode=${code}`).catch(() => null)]);
    try {
      const [{ abilities, version, stale }, player] = await data;
      if (request !== token) return;
      const catalog = new Map(abilities.map(ability => [ability.id, ability]));
      const owned = player?.roster?.find(unit => unit.id?.split(':')[0] === selected.id);
      status.textContent = [
        player?.name ?? 'Player progress unavailable',
        owned ? 'Owned character' : 'Ability definitions only',
        `Comlink game data ${version}`, stale ? 'Cached ability definitions' : '',
      ].filter(Boolean).join(' · ');
      for (const id of selected.skillIds) {
        const ability = catalog.get(id);
        if (!ability) continue;
        const progress = abilityProgress(ability, owned?.skills);
        const row = rows.insertRow();
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = ability.name;
        row.append(name);
        row.insertCell().textContent = progress.currentLevel ?? 'Unavailable';
        row.insertCell().textContent = ability.maxLevel;
        row.insertCell().textContent = progress.upgrades.map(upgrade => [
          upgrade.kind === 'zeta' ? 'Zeta' : 'Omicron', `Lv ${upgrade.level}`, upgrade.mode,
          upgrade.acquired == null ? 'Status unavailable' : upgrade.acquired ? 'Acquired' : 'Not unlocked',
        ].filter(Boolean).join(' · ')).join(' / ') || '—';
      }
      if (!rows.rows.length) status.textContent = 'No ability definitions match this character.';
    } catch (error) {
      data = undefined;
      if (request === token) status.textContent = error.message;
    }
  }

  section.addEventListener('toggle', render);
  return unit => {
    selected = unit;
    section.hidden = !unit?.skillIds?.length;
    if (section.hidden) section.open = false;
    render();
  };
}
