import { captureProgression, compareProgression, describeCapture, readProgression, saveProgression } from './progression-data.js';

const element = id => document.getElementById(id);
const input = element('ally-code');
const form = element('capture');
const captureButton = form.querySelector('button');
const status = element('status');
const earlier = element('earlier');
const later = element('later');
const filter = element('unit-filter');
const view = element('show');
const codePattern = /^[1-9]{9}$/;
const activeKey = 'swgoh-tracker:ally-code';
const number = new Intl.NumberFormat();
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
const labels = { stars: 'Stars', gear: 'Gear tier', relic: 'Relic rank', level: 'Level', mods: 'Equipped mods' };
const upgradeOrder = ['relic', 'stars', 'gear', 'level'];
let history = [];
let activeCode;
let names = new Map();
let comparison;

function displayCapture(capture) {
  return dates.format(new Date(capture.fetchedAt));
}

function setLinks(code) {
  for (const id of ['back', 'audit-link', 'teams-link']) {
    const elementLink = element(id);
    const link = new URL(elementLink.href);
    link.searchParams.set('allyCode', code);
    elementLink.href = link;
  }
}

function categoryMatches(row, category) {
  if (category === 'unknown') return row.unknownFields.length > 0;
  if (category === 'roster') return row.kind === 'appeared' || row.kind === 'absent';
  if (category === 'mods') return row.changes.some(change => change.field === 'mods');
  if (category === 'upgrades') return row.changes.some(change => change.field !== 'mods' && change.to > change.from);
  return row.kind !== 'unknown';
}

function upgradePriority(row) {
  const index = upgradeOrder.findIndex(field => row.changes.some(change => change.field === field && change.to > change.from));
  return index === -1 ? upgradeOrder.length : index;
}

function renderRows() {
  if (!comparison) return;
  const query = filter.value.trim().toLowerCase();
  const matches = comparison.rows.filter(row => {
    const name = names.get(row.id);
    return categoryMatches(row, view.value) && (row.id.toLowerCase().includes(query) || name?.toLowerCase().includes(query));
  });
  const phase = { appeared: 0, changed: 1, absent: 2, unknown: 3 };
  matches.sort((a, b) => phase[a.kind] - phase[b.kind] || upgradePriority(a) - upgradePriority(b) ||
    (names.get(a.id) ?? a.id).localeCompare(names.get(b.id) ?? b.id));
  element('matches').textContent = matches.length
    ? `${number.format(matches.length)} matching units`
    : 'No units match this comparison and filter.';
  element('progression-rows').replaceChildren(...matches.map(entry => {
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = names.get(entry.id) ?? entry.id;
    row.append(name);
    const changes = row.insertCell();
    changes.className = 'progression-changes';
    changes.textContent = ({
      appeared: 'Newly observed in the later roster',
      absent: 'Absent from the later roster',
    })[entry.kind] ?? (entry.changes.map(({ field, from, to }) => `${labels[field]} ${from} → ${to}`).join(' · ') || 'No confirmed change');
    const unknown = row.insertCell();
    unknown.className = 'progression-changes';
    unknown.textContent = entry.unknownFields.map(field => labels[field]).join(' · ') || '—';
    return row;
  }));
}

function renderComparison() {
  comparison = null;
  const details = element('comparison-details');
  const source = element('comparison-source');
  const result = element('comparison-status');
  details.hidden = true;
  source.textContent = '';
  result.textContent = '';
  if (history.length < 2) return;
  const first = history[Number(earlier.value)];
  const second = history[Number(later.value)];
  if (!first || !second || first.fetchedAt >= second.fetchedAt) {
    result.textContent = 'Choose an earlier capture and a later capture.';
    return;
  }
  comparison = compareProgression(first, second);
  const { summary } = comparison;
  source.textContent = first.source === second.source
    ? `${displayCapture(first)} → ${displayCapture(second)} · ${first.source}`
    : `${displayCapture(first)} (${first.source}) → ${displayCapture(second)} (${second.source})`;
  result.textContent = `${number.format(summary.comparedUnits)} shared units compared · ${number.format(summary.absent)} absent from later capture · ${number.format(summary.unknownUnits)} shared units with unavailable fields`;
  element('new-units').textContent = number.format(summary.appeared);
  element('advanced-units').textContent = number.format(summary.upgraded);
  element('changed-mods').textContent = number.format(summary.changedMods);
  renderRows();
  details.hidden = false;
}

function renderHistory() {
  const latest = history.at(-1);
  element('history').hidden = !latest;
  element('comparison').hidden = history.length < 2;
  element('waiting').hidden = history.length > 1;
  if (!latest) {
    renderComparison();
    return;
  }
  const coverage = describeCapture(latest);
  element('account').textContent = latest.name ? `${latest.name} · ${latest.allyCode}` : latest.allyCode;
  element('capture-count').textContent = number.format(history.length);
  element('latest-units').textContent = number.format(coverage.units);
  element('latest-mods').textContent = `${coverage.missingModCounts ? '≥' : ''}${number.format(coverage.equippedMods)}`;
  const missing = coverage.missingModCounts ? ` · ${number.format(coverage.missingModCounts)} unknown mod counts` : '';
  element('latest-source').textContent = `Latest capture ${displayCapture(latest)} · ${latest.source}${missing}`;
  if (history.length >= 2) {
    for (const select of [earlier, later]) {
      select.replaceChildren(...history.map((capture, index) => new Option(`Capture ${index + 1} · ${displayCapture(capture)}`, index)));
    }
    earlier.value = history.length - 2;
    later.value = history.length - 1;
  }
  renderComparison();
}

function showAccount(code) {
  activeCode = code;
  input.value = code;
  setLinks(code);
  try {
    history = readProgression(localStorage, code);
    status.textContent = history.length ? '' : 'Capture a live snapshot to establish your starting point.';
  } catch (error) {
    history = [];
    status.textContent = `Could not open saved captures. ${error.message}`;
  }
  renderHistory();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (captureButton.disabled) return;
  const code = input.value.replace(/[\s-]/g, '');
  if (!codePattern.test(code)) {
    status.textContent = 'Enter nine digits from 1 to 9.';
    return;
  }
  if (activeCode !== code) showAccount(code);
  input.disabled = captureButton.disabled = true;
  status.textContent = 'Capturing the equipped roster from Comlink…';
  try {
    const response = await fetch(`/api/player?allyCode=${code}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Comlink did not return a player.');
    const capture = captureProgression(data);
    if (capture.allyCode !== code) throw new Error('Comlink returned a different account.');
    history = saveProgression(localStorage, capture);
    const url = new URL(location.href);
    url.searchParams.set('allyCode', code);
    window.history.replaceState(null, '', url);
    try { localStorage.setItem(activeKey, code); } catch {}
    renderHistory();
    status.textContent = `Saved capture from ${displayCapture(capture)}.`;
  } catch (error) {
    status.textContent = error.name === 'QuotaExceededError'
      ? 'Browser storage is full. Existing captures are still available.'
      : error.message;
  } finally {
    input.disabled = captureButton.disabled = false;
  }
});

input.addEventListener('change', () => {
  const code = input.value.replace(/[\s-]/g, '');
  if (codePattern.test(code) && activeCode !== code) showAccount(code);
});
earlier.addEventListener('change', renderComparison);
later.addEventListener('change', renderComparison);
filter.addEventListener('input', renderRows);
view.addEventListener('change', renderRows);

let savedCode;
try { savedCode = localStorage.getItem(activeKey); } catch {}
const requestedCode = new URLSearchParams(location.search).get('allyCode');
showAccount([requestedCode, savedCode, input.value].find(code => codePattern.test(code ?? '')));

fetch('/api/character-builds').then(async response => {
  if (!response.ok) return;
  const data = await response.json();
  names = new Map(data.characters.map(unit => [unit.id, unit.name]));
  renderRows();
}).catch(() => {});
