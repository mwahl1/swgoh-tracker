import { evidenceModes, filterEvidenceRecords, filterRaidRuns, normalizeEvidenceBundle } from './evidence-data.js';

import { raidDefinitions } from './raid-planner.js';

const raidNames = Object.fromEntries(raidDefinitions.map(raid => [raid.id, raid.name]));
const element = id => document.getElementById(id);
const value = id => element(id).value;
const add = (parent, tag, label) => {
  const node = document.createElement(tag);
  node.textContent = label;
  parent.append(node);
  return node;
};
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const timestamp = iso => `${date.format(new Date(iso))} UTC`;
const maxFileSize = 5 * 1024 * 1024;
const raidEvidenceKey = 'swgoh-tracker:raid-evidence:v1';
const pageSize = 24;
let evidence;
let rawEvidence;
let sortedProfiles = [];
let sortedRuns = [];
let page = 0;

let savedCode;
try { savedCode = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
const suppliedCode = new URLSearchParams(location.search).get('allyCode');
const allyCode = [suppliedCode, savedCode].find(code => /^[1-9]{9}$/.test(code));
if (allyCode) element('back').href = `/?allyCode=${allyCode}`;

function options(id, allLabel, entries) {
  element(id).replaceChildren(new Option(allLabel, ''), ...entries.map(([label, key]) => new Option(label, key)));
}

function distinct(records, key) {
  return [...new Set(records.map(key))];
}

function labeled(values) {
  return values.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(key => [key, key]);
}

function setFilters() {
  options('evidence-raid', 'All raids', distinct(sortedRuns, run => run.raidId).map(id => [raidNames[id], id]));
  options('evidence-tier', 'All tiers', distinct(sortedRuns, run => run.tier).sort((a, b) => a - b).map(tier => [`Tier ${tier}`, tier]));
  options('evidence-patch', 'All patches', labeled(distinct(sortedRuns, run => run.patch)));
  options('evidence-mode', 'All modes', distinct(sortedProfiles, record => record.mode).map(mode => [evidenceModes[mode], mode]));
  options('evidence-cohort', 'All cohorts', labeled(distinct(sortedProfiles, record => record.cohort.label)));
  const seasons = distinct(sortedProfiles, record => record.season);
  const seasonOptions = labeled(seasons.filter(season => season !== null)).map(([label, key]) => [label, `season:${key}`]);
  if (seasons.includes(null)) seasonOptions.push(['No season specified', 'null']);
  options('evidence-season', 'All seasons', seasonOptions);
}

function list(parent, title, items, ordered = false) {
  if (!items.length) return;
  add(parent, 'h4', title);
  const group = add(parent, ordered ? 'ol' : 'ul', '');
  for (const item of items) add(group, 'li', item);
}

function renderRun(card, run) {
  add(card, 'h3', raidNames[run.raidId]);
  add(card, 'p', `${number.format(run.score)} observed points`).className = 'evidence-score';
  add(card, 'p', `Tier ${run.tier} · Patch ${run.patch} · ${timestamp(run.observedAt)}`);
  list(card, 'Squad', run.team.map((unit, index) =>
    `${unit.unitName ?? unit.unitId}${index === 0 ? ' · Leader' : ''}`), true);
  if (run.notes) add(card, 'p', run.notes);
  if (run.evidenceUrl) {
    const link = add(card, 'a', 'Open run source');
    link.href = run.evidenceUrl;
    link.rel = 'noopener noreferrer';
  }
}

function renderProfile(card, profile) {
  add(card, 'h3', profile.unitName ?? profile.unitId);
  add(card, 'p', profile.unitName ? `${profile.unitId} · ${profile.label}` : profile.label);
  add(card, 'p', [
    evidenceModes[profile.mode],
    profile.season ? `Season ${profile.season}` : null,
    profile.cohort.label,
    profile.cohort.league,
  ].filter(Boolean).join(' · '));
  add(card, 'p', `${number.format(profile.sampleSize)} in sample · ${timestamp(profile.observedAt)}`);
  if (profile.usagePercent !== null) add(card, 'p', `${number.format(profile.usagePercent)}% observed usage`);
  list(card, 'Mod sets', profile.sets.map(set => `${set.name} · ${set.pieces} pieces`));
  list(card, 'Primary stats', profile.primaries.map(primary => {
    const slot = primary.slot[0].toUpperCase() + primary.slot.slice(1);
    const rate = primary.observedPercent === null ? '' : ` · ${number.format(primary.observedPercent)}%`;
    return `${slot} · ${primary.stat}${rate}`;
  }));
  list(card, 'Secondary priorities', profile.secondaries, true);
  list(card, 'Target stats', profile.targets.map(target =>
    `${target.stat} · ${number.format(target.value)} ${target.unit}`));
}

function render() {
  if (!evidence) return;
  const showRaid = value('dataset') === 'raid';
  for (const id of ['raid', 'tier', 'patch']) element(`${id}-filter`).hidden = !showRaid;
  for (const id of ['cohort', 'mode', 'season']) element(`${id}-filter`).hidden = showRaid;
  element('evidence-context').textContent = showRaid
    ? 'Scores are observations from the imported runs. Your account’s score and tier ceiling depend on the selected raid and squad.'
    : 'Percentages describe the reported cohort. Sample sizes may overlap across profiles.';
  const tier = value('evidence-tier');
  const season = value('evidence-season');
  const query = value('evidence-search');
  const matches = showRaid
    ? filterRaidRuns(sortedRuns, {
      query, raidId: value('evidence-raid'), tier: tier === '' ? undefined : Number(tier), patch: value('evidence-patch'),
    })
    : filterEvidenceRecords(sortedProfiles, {
      query, mode: value('evidence-mode'), cohort: value('evidence-cohort'),
      season: season === '' ? undefined : season === 'null' ? null : season.slice('season:'.length),
    });
  const pages = Math.ceil(matches.length / pageSize);
  page = Math.min(page, Math.max(0, pages - 1));
  const total = showRaid ? sortedRuns.length : sortedProfiles.length;
  element('evidence-count').textContent = matches.length
    ? `${number.format(matches.length)} of ${number.format(total)} ${showRaid ? 'raid runs' : 'mod profiles'}`
    : 'No records match these filters.';
  element('evidence-matches').replaceChildren(...matches.slice(page * pageSize, (page + 1) * pageSize).map(record => {
    const card = document.createElement('article');
    card.className = 'evidence-card';
    if (showRaid) renderRun(card, record);
    else renderProfile(card, record);
    return card;
  }));
  element('evidence-pager').hidden = pages <= 1;
  element('previous').disabled = page === 0;
  element('next').disabled = page + 1 >= pages;
  element('page-number').textContent = pages ? `${page + 1} of ${pages}` : '';
}

function loadBundle(bundle, raw) {
  evidence = bundle;
  rawEvidence = raw;
  sortedProfiles = bundle.records.toSorted((a, b) => b.observedAt.localeCompare(a.observedAt));
  sortedRuns = bundle.raidRuns.toSorted((a, b) => b.observedAt.localeCompare(a.observedAt));
  const sourceLink = element('source-link');
  sourceLink.href = bundle.source.url;
  sourceLink.textContent = bundle.source.provider;
  element('source-date').textContent = ` · Exported ${timestamp(bundle.exportedAt)}`;
  const { reference, scopes } = bundle.source.permission;
  element('source-permission').textContent = `Permission reference · ${reference} · ${scopes.join(', ')}`;
  const characters = new Set(bundle.records.map(record => record.unitId)).size;
  const raids = new Set(bundle.raidRuns.map(run => run.raidId)).size;
  element('coverage').textContent = `${number.format(bundle.records.length)} mod profiles across ${number.format(characters)} characters · ${number.format(bundle.raidRuns.length)} runs across ${number.format(raids)} raids`;
  element('dataset').value = sortedRuns.length ? 'raid' : 'mods';
  element('dataset').options[0].disabled = !sortedRuns.length && Boolean(sortedProfiles.length);
  element('dataset').options[1].disabled = !sortedProfiles.length && Boolean(sortedRuns.length);
  element('evidence-search').value = '';
  element('evidence-overview').hidden = false;
  element('clear-button').hidden = false;
  element('use-in-raids').hidden = !sortedRuns.length;
  element('use-in-builds').hidden = !sortedProfiles.length;
  element('handoff-status').textContent = '';
  page = 0;
  setFilters();
  render();
}

const form = element('evidence-import');
const feedback = element('import-status');
form.addEventListener('submit', async event => {
  event.preventDefault();
  const open = element('import-button');
  if (open.disabled) return;
  const file = element('evidence-file').files[0];
  if (!file) return;
  open.disabled = true;
  element('clear-button').disabled = true;
  try {
    if (file.size > maxFileSize) throw new Error('Choose a JSON file no larger than 5 MB.');
    const content = await file.text();
    let parsed;
    try { parsed = JSON.parse(content); } catch { throw new Error('The file could not be read as JSON.'); }
    loadBundle(normalizeEvidenceBundle(parsed), content);
    form.reset();
    feedback.textContent = `Opened ${file.name}.`;
  } catch (error) {
    feedback.textContent = evidence ? `${error.message} The previous export is still open.` : error.message;
  } finally {
    open.disabled = false;
    element('clear-button').disabled = false;
  }
});
element('import-button').disabled = false;

element('clear-button').addEventListener('click', () => {
  evidence = undefined;
  rawEvidence = undefined;
  sortedProfiles = [];
  sortedRuns = [];
  element('evidence-overview').hidden = true;
  element('evidence-matches').replaceChildren();
  element('source-link').removeAttribute('href');
  for (const id of ['source-link', 'source-date', 'source-permission', 'coverage']) element(id).textContent = '';
  setFilters();
  element('evidence-search').value = '';
  element('clear-button').hidden = true;
  element('use-in-raids').hidden = true;
  element('use-in-builds').hidden = true;
  element('handoff-status').textContent = '';
  feedback.textContent = 'Evidence cleared.';
  form.reset();
  element('evidence-file').focus();
});

function shareEvidence(key, destination) {
  if (!rawEvidence) return;
  try {
    sessionStorage.setItem(key, rawEvidence);
    location.assign(allyCode ? `${destination}?allyCode=${allyCode}` : destination);
  } catch {
    element('handoff-status').textContent = 'Could not share the export in this tab. The evidence is still open here.';
  }
}

element('use-in-raids').addEventListener('click', () => {
  if (sortedRuns.length) shareEvidence(raidEvidenceKey, '/raids');
});
element('use-in-builds').addEventListener('click', () => {
  if (sortedProfiles.length) shareEvidence('swgoh-tracker:build-evidence:v1', '/builds');
});

for (const id of ['dataset', 'evidence-search', 'evidence-raid', 'evidence-tier', 'evidence-patch', 'evidence-mode', 'evidence-cohort', 'evidence-season']) {
  element(id).addEventListener('input', () => {
    page = 0;
    render();
  });
}
for (const [id, change] of [['previous', -1], ['next', 1]]) {
  element(id).addEventListener('click', () => {
    page += change;
    render();
  });
}
