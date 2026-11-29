const element = id => document.getElementById(id);
const form = element('lookup');
const input = element('ally-code');
const button = form.querySelector('button');
const status = element('status');
const profile = element('profile');
const format = element('format');
const storageKey = 'swgoh-tracker:ally-code';
const codePattern = /^[1-9]{9}$/;
const number = new Intl.NumberFormat();
const missing = 'Unavailable';
let seasons = [];

function showInteger(value) {
  if (Number.isSafeInteger(value)) return number.format(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return number.format(BigInt(value));
  return missing;
}

function showLeague(value) {
  return typeof value === 'string' && value.length
    ? value.toLowerCase().replace(/^[a-z]/, first => first.toUpperCase()) : missing;
}

function showId(value) {
  return typeof value === 'string' && value.length || Number.isInteger(value) ? String(value) : missing;
}

function showSeason(value) {
  const id = showId(value);
  const suffix = /(?:^|_)(\d+[a-z]?)$/i.exec(id)?.[1];
  return suffix ? `Season ${suffix.toUpperCase()}` : id;
}

function renderSeasons() {
  const filter = format.value;
  const matching = seasons.filter(season => !filter || season.format === filter);
  element('season-count').textContent = seasons.length
    ? `${number.format(matching.length)} of ${number.format(seasons.length)} reported seasons`
    : 'Comlink returned no season history for this player.';
  element('season-table').hidden = !matching.length;
  element('season-rows').replaceChildren(...matching.map(season => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = showSeason(season.id);
    if (season.id != null) heading.title = String(season.id);
    row.append(heading);
    for (const value of [showId(season.format), showLeague(season.league), showId(season.divisionId), showInteger(season.points)]) {
      row.insertCell().textContent = value;
    }
    return row;
  }));
}

function setLinks(allyCode) {
  for (const [id, path, mode] of [['back', '/'], ['squads-three', '/teams', 'gac3'],
    ['squads', '/teams', 'gac5'], ['fleets', '/fleet']]) {
    const params = new URLSearchParams({ allyCode });
    if (mode) params.set('mode', mode);
    element(id).href = `${path}?${params}`;
  }
}

function renderPlayer(player, allyCode) {
  const { grandArena, power } = player;
  const seasonList = Array.isArray(grandArena?.seasons) ? grandArena.seasons : [];
  seasons = seasonList.slice().reverse();
  const formats = [...new Set(seasons.map(season => season.format).filter(Boolean))].sort();
  format.replaceChildren(new Option('All formats', ''), ...formats.map(value => new Option(value, value)));
  format.disabled = !formats.length;
  element('player').textContent = player.name || allyCode;
  element('rating').textContent = showInteger(grandArena?.rating);
  element('league').textContent = showLeague(grandArena?.league);
  element('division').textContent = showId(grandArena?.divisionId);
  for (const field of ['total', 'characters', 'ships']) {
    element(`power-${field}`).textContent = showInteger(power?.[field]);
  }
  renderSeasons();
  setLinks(allyCode);
  profile.hidden = false;
}

format.addEventListener('change', renderSeasons);
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (button.disabled) return;
  const allyCode = input.value.replace(/[\s-]/g, '');
  if (!codePattern.test(allyCode)) {
    status.textContent = 'Enter nine digits from 1 to 9.';
    input.focus();
    return;
  }
  button.disabled = true;
  profile.hidden = true;
  status.textContent = 'Loading Grand Arena profile from Comlink…';
  try {
    const response = await fetch(`/api/player?allyCode=${allyCode}`, { signal: AbortSignal.timeout(20000) });
    const player = await response.json();
    if (!response.ok) throw new Error(player.error || 'Could not load the player.');
    const fetchedAt = new Date(player.fetchedAt);
    const source = player.source ? ` at ${player.source}` : '';
    const time = Number.isFinite(fetchedAt.getTime()) ? ` · ${fetchedAt.toLocaleString()}` : '';
    renderPlayer(player, allyCode);
    input.value = allyCode;
    const url = new URL(location.href);
    url.searchParams.set('allyCode', allyCode);
    history.replaceState(null, '', url);
    try { localStorage.setItem(storageKey, allyCode); } catch {}
    status.textContent = `Comlink snapshot${source}${time}`;
  } catch (error) {
    status.textContent = error.name === 'TimeoutError' ? 'Comlink took too long to respond. Try again.' : error.message;
  } finally {
    button.disabled = false;
  }
});

const requested = new URLSearchParams(location.search).get('allyCode');
let saved;
try { saved = localStorage.getItem(storageKey); } catch {}
input.value = [requested, saved, '578459869'].find(code => codePattern.test(code ?? ''));
setLinks(input.value);
form.requestSubmit();
