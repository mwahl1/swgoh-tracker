import { evaluateRaid, raidDefinitions, maxAttempts } from '/raid-planner.js';
import { rankRaidUpgrades } from '/raid-upgrades.js';
import { readRaidHistory, recordRaidScore } from '/raid-history.js';
import { normalizeEvidenceBundle } from '/evidence-data.js';
import { characterPortrait } from '/unit-visuals.js';

const el = id => document.getElementById(id);
const form = el('raid-lookup');
const input = el('ally-code');
const status = el('raid-status');
const section = el('raid-results');
const includeEra = el('include-era');
const picker = el('raid-picker');
const patch = el('raid-patch');
const importStatus = el('raid-import-status');
const number = new Intl.NumberFormat();
const pattern = /^[1-9]{9}$/;
const params = new URLSearchParams(location.search);
const initial = params.get('allyCode');
let saved;
try { saved = localStorage.getItem('swgoh-tracker:ally-code'); } catch {}
input.value = [initial, saved, '578459869'].find(code => pattern.test(code ?? ''));
let player;
let characters = new Map();
let raidTagsById;
let evidence;
let personalRuns = [];
let recordable = [];
picker.replaceChildren(...raidDefinitions.map(raid => new Option(raid.archived ? `${raid.name} (archived)` : raid.name, raid.id)));
if (raidDefinitions.some(raid => raid.id === params.get('raid'))) picker.value = params.get('raid');

const selectedRaid = () => raidDefinitions.find(raid => raid.id === picker.value);

function updatePatchChoices() {
  const previous = patch.value;
  const patches = [...new Set(allRuns().filter(run => run.raidId === picker.value).map(run => run.patch))].sort();
  patch.replaceChildren(new Option('All recorded patches', ''), ...patches.map(value => new Option(value, value)));
  if (patches.includes(previous)) patch.value = previous;
  patch.disabled = patches.length < 2;
}

function allRuns() {
  return [...personalRuns, ...(evidence?.raidRuns ?? []).map(run => ({ ...run, provider: evidence.source.provider }))];
}

function loadEvidence(raw) {
  const next = normalizeEvidenceBundle(JSON.parse(raw));
  if (!next.raidRuns.length) throw new Error('The file contains no raid runs.');
  evidence = next;
  updatePatchChoices();
  importStatus.textContent = `${number.format(next.raidRuns.length)} runs loaded from ${next.source.provider} for this session.`;
}

try {
  const shared = sessionStorage.getItem('swgoh-tracker:raid-evidence:v1');
  if (shared) loadEvidence(shared);
} catch (error) {
  importStatus.textContent = error.message;
}

function text(tag, value, parent) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
  return node;
}

function showLineup(parent, lineup, gaps) {
  const list = document.createElement('ol');
  list.className = 'raid-lineup';
  lineup.forEach((id, index) => {
    const character = characters.get(id) ?? { name: id };
    const item = document.createElement('li');
    const notes = gaps.filter(gap => gap.id === id).map(gap => gap.label);
    item.append(characterPortrait(character));
    const info = document.createElement('span');
    text('strong', character.name, info);
    if (index === 0 || notes.length) text('small', [index === 0 ? 'Leader' : '', ...notes].filter(Boolean).join(' · '), info);
    item.append(info);
    list.append(item);
  });
  parent.append(list);
}

function showRun(parent, { bestRun, observedRuns }) {
  if (!bestRun) return;
  const run = bestRun;
  text('p', `Best observed ${number.format(run.score)} · Tier ${run.tier} · ${run.patch} · ${observedRuns} matching runs · ${run.provider}`, parent);
  if (run.evidenceUrl) {
    const link = text('a', 'View run source', parent);
    link.href = run.evidenceUrl;
    link.rel = 'noreferrer';
  }
}

function render() {
  if (!player) return;
  const raid = selectedRaid();
  const options = {
    raid, includeEraUnits: includeEra.checked, runs: allRuns(), observedPatch: patch.value, raidTagsById,
  };
  const result = evaluateRaid(player.roster, options);
  el('raid-name').textContent = raid.name;
  el('raid-context').textContent = raid.archived
    ? 'Archived raid. Check launch availability in game.'
    : 'See which teams you can use and the hardest difficulty each team can enter.';
  el('include-era-label').hidden = !raid.eraGated;
  el('raid-mechanics').href = raid.mechanicsUrl;
  el('raid-guide').href = raid.guide;
  el('raid-attempts').textContent = `${result.attempts.length}/${raid.maxAttempts ?? maxAttempts}`;
  el('raid-ceiling').textContent = number.format(result.ceiling);
  el('raid-evidence-count').textContent = result.attempts.filter(attempt => attempt.bestRun).length;
  el('raid-scope').textContent = [
    'These points assume full points on every listed attempt. Each character can be used once. Actual scores depend on how the battles go.',
    raidTagsById ? '' : 'The examples use published entry rules. Check character eligibility in game.',
    result.complete ? '' : 'This is the best plan found within the search limit.',
  ].filter(Boolean).join(' ');
  const attempts = el('raid-attempt-list');
  attempts.replaceChildren();
  for (const attempt of result.attempts) {
    const item = text('li', `${attempt.name} · Difficulty ${attempt.highest.tier} · Up to ${number.format(attempt.highest.cap)} points · ${attempt.lineup.map(id => characters.get(id)?.name ?? id).join(', ')} · `, attempts);
    const modLink = text('a', 'Prepare squad mods', item);
    modLink.href = `/remod?${new URLSearchParams({ allyCode: player.allyCode, units: attempt.lineup.join(',') })}`;
  }
  if (!result.attempts.length) text('li', 'You can’t field a complete team from these examples yet. See who to unlock or upgrade below.', attempts);
  const upgrades = el('raid-upgrade-list');
  upgrades.replaceChildren();
  for (const suggestion of rankRaidUpgrades(player.roster, options, result).slice(0, 6)) {
    const character = characters.get(suggestion.id)?.name ?? suggestion.id;
    const target = suggestion.changes.map(({ field, to }) => field === 'stars' ? `${to} stars` :
      `${field === 'gear' ? 'Gear' : 'Relic'} ${to}`).join(' · ');
    const impact = suggestion.affectedAttempts.map(attempt => `${attempt.name}, Tier ${attempt.tier}`).join(' / ');
    text('li', `${character} · ${suggestion.unlock ? 'Unlock to ' : ''}${target} · +${number.format(suggestion.delta)} potential points · ${impact}`, upgrades);
  }
  if (!upgrades.childElementCount) text('li', 'No single-character upgrade raised the ceiling for the listed squads.', upgrades);
  const gallery = el('raid-squads');
  gallery.replaceChildren();
  for (const group of result.groups) {
    const card = document.createElement('article');
    card.className = 'build-profile raid-card';
    const [best, ...other] = group.variants;
    text('h3', group.name, card);
    text('p', best.highest ? `You can use this team at difficulty ${best.highest.tier} · Up to ${number.format(best.highest.cap)} points`
      : `You own ${best.owned} of ${best.lineup.length}. See what you need to enter the easiest difficulty.`, card).className = 'raid-tier';
    text('p', group.notes, card);
    if (group.guide) {
      const guide = text('a', 'View documented run', card);
      guide.href = group.guide;
      guide.rel = 'noreferrer';
    }
    text('h4', best.highest ? 'Best lineup for your roster' : 'Closest lineup for your roster', card);
    if (best.next && best.highest) text('p', `The upgrades shown would let this lineup enter difficulty ${best.next.tier}.`, card).className = 'source-note';
    showLineup(card, best.lineup, best.gaps);
    const reference = group.slots.map(slot => slot[0]);
    if (new Set(reference).size === reference.length) {
      const names = reference.map(id => characters.get(id)?.name ?? id);
      text('p', `Example lineup: ${names.join(', ')}.`, card).className = 'source-note';
      const substitutes = best.lineup.filter(id => !reference.includes(id));
      if (substitutes.length) {
        text('p', `Your lineup uses ${substitutes.map(id => characters.get(id)?.name ?? id).join(', ')} as substitutes.`, card);
        const example = group.variants.find(variant => variant.lineup.every((id, index) => id === reference[index]));
        if (example?.next && example.gaps.length) {
          const needs = example.gaps.map(({ id, label }) => `${characters.get(id)?.name ?? id}: ${label}`);
          text('p', `For the example lineup to enter difficulty ${example.next.tier}: ${needs.join('; ')}.`, card);
        }
      }
    }
    showRun(card, best);
    if (other.length) {
      const details = document.createElement('details');
      text('summary', `Other lineups (${other.length})`, details);
      for (const variant of other) {
        text('p', variant.highest ? `Difficulty ${variant.highest.tier} · Up to ${number.format(variant.highest.cap)} points` : 'What you need for the easiest difficulty', details);
        showLineup(details, variant.lineup, variant.gaps);
        showRun(details, variant);
      }
      card.append(details);
    }
    gallery.append(card);
  }
  renderRecordForm(raid, result);
}

const recordLineup = el('raid-record-lineup');
const recordTier = el('raid-record-tier');
const recordScore = el('raid-record-score');
const selectedLineup = () => recordable.find(item => item.key === recordLineup.value);

function renderRecordTiers() {
  const previous = recordTier.value;
  const lineup = selectedLineup();
  const tiers = lineup ? selectedRaid().tiers.slice(0, lineup.highest.tier + 1) : [];
  recordTier.replaceChildren(...tiers.map(tier => new Option(`Tier ${tier.tier}`, tier.tier)));
  if (tiers.some(tier => String(tier.tier) === previous)) recordTier.value = previous;
  else if (lineup) recordTier.value = lineup.highest.tier;
  recordTier.disabled = recordScore.disabled = el('raid-record-submit').disabled = !lineup;
  if (lineup) recordScore.max = selectedRaid().tiers[Number(recordTier.value)].cap;
}

function renderRecordForm(raid, result) {
  const previous = recordLineup.value;
  recordable = [...new Map(result.groups.flatMap(group => group.variants.filter(variant => variant.highest).map(variant => {
    const key = variant.lineup.join(',');
    return [key, { ...variant, key, name: group.name }];
  }))).values()];
  recordLineup.replaceChildren(...recordable.map(item => new Option(
    `${item.name} · ${item.lineup.map(id => characters.get(id)?.name ?? id).join(', ')}`, item.key,
  )));
  if (recordable.some(item => item.key === previous)) recordLineup.value = previous;
  recordLineup.disabled = !recordable.length;
  renderRecordTiers();
  const history = el('raid-record-history');
  history.replaceChildren();
  const recent = personalRuns.filter(run => run.raidId === raid.id).slice(0, 5);
  for (const run of recent) {
    const leader = characters.get(run.team[0].unitId)?.name ?? run.team[0].unitId;
    text('li', `${number.format(run.score)} points · Tier ${run.tier} · ${leader} lead · ${run.patch} · ${new Date(run.observedAt).toLocaleDateString()}`, history);
  }
}

async function read(path) {
  const response = await fetch(path);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled) return;
  const code = input.value.replace(/[\s-]/g, '');
  if (!pattern.test(code)) {
    status.textContent = 'Enter nine digits from 1 to 9.';
    return;
  }
  section.hidden = true;
  player = undefined;
  el('raid-record-status').textContent = '';
  button.disabled = true;
  status.textContent = 'Loading roster from Comlink…';
  try {
    const [snapshot, builds] = await Promise.all([
      read(`/api/player?allyCode=${code}`), read('/api/character-builds').catch(() => null),
    ]);
    if (!Array.isArray(snapshot.roster)) throw new Error('The Comlink roster is unavailable.');
    characters = new Map((builds?.characters ?? []).map(character => [character.id, character]));
    const tagged = (builds?.characters ?? []).filter(character => Array.isArray(character.raidTags));
    raidTagsById = tagged.length ? new Map(tagged.map(character => [character.id, character.raidTags])) : undefined;
    player = snapshot;
    personalRuns = [];
    try { personalRuns = readRaidHistory(localStorage, code); } catch (error) {
      el('raid-record-status').textContent = error.message;
    }
    updatePatchChoices();
    el('raid-back').href = `/?allyCode=${code}`;
    el('raid-loadouts').href = `/loadouts?allyCode=${code}`;
    const url = new URL(location.href);
    url.searchParams.set('allyCode', code);
    history.replaceState(null, '', url);
    try { localStorage.setItem('swgoh-tracker:ally-code', code); } catch {}
    status.textContent = `${player.name ?? code} · Comlink roster`;
    render();
    section.hidden = false;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

el('raid-evidence').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error('Choose an evidence file smaller than 5 MB.');
    loadEvidence(await file.text());
    render();
  } catch (error) {
    importStatus.textContent = error.message;
  }
});

includeEra.addEventListener('change', render);
patch.addEventListener('change', render);
recordLineup.addEventListener('change', renderRecordTiers);
recordTier.addEventListener('change', renderRecordTiers);
el('raid-record').addEventListener('submit', event => {
  event.preventDefault();
  const lineup = selectedLineup();
  if (!lineup || !player) return;
  try {
    personalRuns = recordRaidScore(localStorage, player.allyCode, {
      raidId: picker.value, lineup: lineup.lineup, tier: Number(recordTier.value),
      score: recordScore.valueAsNumber, patch: el('raid-record-patch').value,
    });
    recordScore.value = '';
    updatePatchChoices();
    render();
    el('raid-record-status').textContent = 'Score saved on this browser.';
  } catch (error) {
    el('raid-record-status').textContent = error.message;
  }
});
picker.addEventListener('change', () => {
  const url = new URL(location.href);
  url.searchParams.set('raid', picker.value);
  history.replaceState(null, '', url);
  updatePatchChoices();
  render();
});
form.requestSubmit();
