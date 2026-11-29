import { abilityProgress } from './ability-progress.js';
import { grandArenaReferences } from './gac-lineups.js';

const allyCodeKey = 'swgoh-tracker:ally-code';
const storageKey = 'swgoh-tracker:squad-templates:v1';
const idPattern = /^[A-Z0-9_]+$/;
const allyCodePattern = /^[1-9]{9}$/;
const raidTiers = [
  [1, 0, 300000], [12, 0, 450000], [13, 2, 600000], [13, 4, 900000],
  [13, 6, 1200000], [13, 8, 1800000], [13, 9, 2700000], [13, 10, 3600000],
].map(([gear, relic, points]) => ({ stars: 4, gear, relic, points }));

function baseId(id) {
  return id.trim().split(':', 1)[0].toUpperCase();
}

const progression = unit => (unit.gear ?? 0) * 10 + Math.max(0, (unit.relic ?? 2) - 2) * 10 + (unit.stars ?? 0);

export function rankRosterFits(results) {
  return [...results].sort((a, b) => {
    const measure = result => result.assignment.filter(Boolean).map(choice => progression(choice.unit));
    const left = measure(a);
    const right = measure(b);
    return b.ready / b.slots.length - a.ready / a.slots.length ||
      Math.min(...(right.length ? right : [0])) - Math.min(...(left.length ? left : [0])) ||
      right.reduce((sum, value) => sum + value, 0) - left.reduce((sum, value) => sum + value, 0);
  });
}

export function parseSlots(value, mode) {
  const slots = value.split(/\r?\n/).filter(line => line.trim()).map(line => line.split('|').map(baseId));
  const limit = mode === 'gac3' ? 3 : 5;
  const exact = mode === 'gac3' || mode === 'gac5';
  if (!slots.length || slots.length > limit || (exact && slots.length !== limit)) {
    throw new Error(exact ? `Enter exactly ${limit} slots for this mode.` : `Enter between one and ${limit} slots.`);
  }
  if (slots.some(slot => slot.length > 4 || slot.some(id => !idPattern.test(id)))) {
    throw new Error('Use valid unit IDs and up to four choices in each slot.');
  }
  return slots.map(slot => [...new Set(slot)]);
}

function getGaps(unit, gates) {
  if (!unit) return ['Missing from roster'];
  const relic = unit.relic == null ? null : Math.max(0, unit.relic - 2);
  return [
    [unit.stars, gates.stars, 'stars'],
    [unit.gear, gates.gear, 'gear'],
    [relic, gates.relic, 'relic'],
  ].flatMap(([value, minimum, label]) => {
    if (!minimum || (value != null && value >= minimum)) return [];
    return [value == null ? `Unknown ${label} · needs ${minimum}` : `${label} ${value} → ${minimum}`];
  });
}

function abilityGaps(unit, unitId, gates, definitions) {
  if (!unit || !Array.isArray(gates)) return [];
  return gates.filter(gate => gate.unitId === unitId).flatMap(({ skillId, minimumLevel }) => {
    const definition = definitions?.get(skillId);
    const label = definition?.name ?? skillId;
    const applicable = !Array.isArray(unit.skillIds) || unit.skillIds.includes(skillId);
    const level = definition && applicable ? abilityProgress(definition, unit.skills).currentLevel : null;
    if (level == null) return [`${label} level unavailable · needs ${minimumLevel}`];
    if (level >= minimumLevel) return [];
    const missing = minimumLevel - level;
    return [`${label} level ${level} → ${minimumLevel} (${missing} ${missing === 1 ? 'level' : 'levels'} missing)`];
  });
}

export function evaluateTeam(template, roster, raidTier, unavailable = new Set(), abilityDefinitions) {
  const gates = { ...template.gates };
  if (raidTier) {
    for (const gate of Object.keys(gates)) gates[gate] = Math.max(gates[gate], raidTier[gate]);
  }
  const slots = template.slots.map(slot => slot.map(id => {
    const unit = roster.get(id);
    const gaps = [...getGaps(unit, gates), ...abilityGaps(unit, id, template.abilityGates, abilityDefinitions)];
    if (unavailable.has(id)) gaps.push('Already assigned');
    return { id, unit, gaps };
  }));
  const used = new Set();
  const assignment = [];
  let best = { assignment: [], ready: -1, equipped: 0 };
  let bestFit = -1;
  function search(index, ready, equipped, fit) {
    if (index === slots.length) {
      if (ready > best.ready || (ready === best.ready && fit > bestFit)) {
        best = { assignment: [...assignment], ready, equipped };
        bestFit = fit;
      }
      return;
    }
    for (const choice of slots[index]) {
      if (choice.gaps.length || used.has(choice.id)) continue;
      used.add(choice.id);
      assignment.push(choice);
      const mods = choice.unit.mods ?? 0;
      search(index + 1, ready + 1, equipped + mods, fit + (template.reference ? progression(choice.unit) : mods));
      assignment.pop();
      used.delete(choice.id);
    }
    assignment.push(null);
    search(index + 1, ready, equipped, fit);
    assignment.pop();
  }
  search(0, 0, 0, 0);
  return { template, slots, gates, ...best };
}

export function farmingPriorities(results, roster, raidTier, abilityDefinitions) {
  const candidates = new Map();
  const nearReady = results.filter(result => result.ready === result.slots.length - 1);
  for (const result of nearReady) {
    const { stars, gear, relic } = result.gates;
    for (const choice of result.slots.flat()) {
      if (!choice.gaps.length) continue;
      const key = JSON.stringify([choice.id, stars, gear, relic]);
      if (!candidates.has(key)) candidates.set(key, {
        id: choice.id, current: choice.unit, gaps: choice.gaps, stars, gear, relic,
      });
    }
  }
  const priorities = [];
  for (const candidate of candidates.values()) {
    const unlocked = [];
    const simulatedRoster = new Map(roster);
    simulatedRoster.set(candidate.id, {
      ...candidate.current,
      stars: Math.max(candidate.stars, candidate.current?.stars ?? 0),
      gear: Math.max(candidate.gear, candidate.current?.gear ?? 0),
      relic: Math.max(candidate.relic + 2, candidate.current?.relic ?? 0),
    });
    for (const result of nearReady) {
      if (result.slots.some(slot => slot.some(choice => choice.id === candidate.id)) &&
          evaluateTeam(result.template, simulatedRoster, raidTier, undefined, abilityDefinitions).ready === result.slots.length) {
        unlocked.push(result.template.name);
      }
    }
    if (unlocked.length) priorities.push({ ...candidate, unlocked });
  }
  return priorities.sort((a, b) => b.unlocked.length - a.unlocked.length ||
    a.gaps.length - b.gaps.length || a.id.localeCompare(b.id));
}

export function selectTeams(results, roster, raidTier, abilityDefinitions) {
  const ready = results.filter(result => result.ready === result.slots.length)
    .sort((a, b) => b.equipped - a.equipped);
  const assigned = new Set();
  const selected = [];
  const limit = raidTier ? 5 : ready.length;
  for (const result of ready) {
    if (selected.length === limit) break;
    const available = evaluateTeam(result.template, roster, raidTier, assigned, abilityDefinitions);
    if (available.ready !== available.slots.length) continue;
    for (const choice of available.assignment) assigned.add(choice.id);
    selected.push(available);
  }

  // Use the greedy solution as a baseline while checking alternate slot assignments.
  let best = { teams: selected, equipped: selected.reduce((sum, team) => sum + team.equipped, 0) };
  if (ready.length > 30) return { ...best, complete: false };
  const path = [];
  const used = new Set();
  let budget = 25000;
  function search(index, equipped) {
    if (budget <= 0) return;
    budget--;
    if (path.length > best.teams.length || (path.length === best.teams.length && equipped > best.equipped)) {
      best = { teams: [...path], equipped };
    }
    if (path.length === limit || index === ready.length || path.length + ready.length - index < best.teams.length) return;
    const candidate = ready[index];
    const assignment = [];
    function assign(slot, modCount) {
      if (budget <= 0) return;
      budget--;
      if (slot === candidate.slots.length) {
        path.push({ ...candidate, assignment: [...assignment], equipped: modCount });
        search(index + 1, equipped + modCount);
        path.pop();
        return;
      }
      for (const item of candidate.slots[slot]) {
        if (item.gaps.length || used.has(item.id)) continue;
        used.add(item.id);
        assignment.push(item);
        assign(slot + 1, modCount + (item.unit.mods ?? 0));
        assignment.pop();
        used.delete(item.id);
      }
    }
    assign(0, 0);
    search(index + 1, equipped);
  }
  search(0, 0);
  return { ...best, complete: budget > 0 };
}

function startPlanner() {
  const element = id => document.getElementById(id);
  const lookup = element('lookup');
  const allyCodeInput = element('ally-code');
  const status = element('team-status');
  const mode = element('team-mode');
  const view = element('planner-view');
  const requestedMode = new URLSearchParams(location.search).get('mode');
  if ([...view.options].some(option => option.value === requestedMode)) view.value = requestedMode;
  const tier = element('raid-tier');
  const slotsInput = element('team-slots');
  const gateUnit = element('gate-unit');
  const gateAbility = element('gate-ability');
  const gateLevel = element('gate-level');
  const addGate = element('add-ability-gate');
  const gateStatus = element('ability-gate-status');
  let roster = null;
  let templates = [];
  let suggestions = [];
  let characters = new Map();
  let abilities = new Map();
  let abilityGates = [];
  let editingId = null;
  let cachedCode;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored)) templates = stored;
    cachedCode = localStorage.getItem(allyCodeKey);
  } catch {
    status.textContent = 'Saved templates could not be loaded.';
  }
  const urlCode = new URLSearchParams(location.search).get('allyCode');
  allyCodeInput.value = [urlCode, cachedCode, allyCodeInput.value].find(code => allyCodePattern.test(code));

  tier.replaceChildren(...raidTiers.map((entry, index) => {
    const option = document.createElement('option');
    option.value = index;
    const gate = entry.relic ? `Relic ${entry.relic}` : index ? 'Gear XII' : '4 stars';
    option.textContent = `Tier ${index} · ${gate} · ${entry.points.toLocaleString()} points`;
    return option;
  }));

  function addText(tag, text, parent) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function gateLabel(gate) {
    const name = characters.get(gate.unitId)?.name ?? gate.unitId;
    const ability = abilities.get(gate.skillId)?.name ?? gate.skillId;
    return `${name} · ${ability} · minimum level ${gate.minimumLevel}`;
  }

  function renderGates() {
    const list = element('ability-gate-list');
    list.replaceChildren();
    abilityGates.forEach((gate, index) => {
      const label = gateLabel(gate);
      const row = addText('li', label, list);
      const remove = addText('button', 'Remove requirement', row);
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${label}`);
      remove.addEventListener('click', () => {
        abilityGates = abilityGates.filter((_, position) => position !== index);
        renderGates();
        addGate.focus();
      });
    });
  }

  function renderGateLevel(reset = false) {
    const definition = abilities.get(gateAbility.value);
    const hasLevels = definition?.maxLevel > 0;
    gateLevel.disabled = addGate.disabled = !hasLevels;
    if (!hasLevels) {
      gateLevel.value = '';
      gateLevel.removeAttribute('max');
      return;
    }
    gateLevel.max = definition.maxLevel;
    if (reset || !gateLevel.value) gateLevel.value = definition.maxLevel;
  }

  function renderGateAbilities() {
    const oldAbility = gateAbility.value;
    const available = (characters.get(gateUnit.value)?.skillIds ?? []).map(id => abilities.get(id)).filter(Boolean);
    gateAbility.replaceChildren(...available.map(ability => new Option(ability.name ?? ability.id, ability.id)));
    gateAbility.disabled = !available.length;
    if (available.some(ability => ability.id === oldAbility)) gateAbility.value = oldAbility;
    renderGateLevel(oldAbility !== gateAbility.value);
    gateStatus.textContent = !abilities.size ? 'Ability definitions are unavailable.' :
      !gateUnit.value ? 'Enter a character or alternative in the unit list.' :
        !available.length ? 'No ability definitions are available for this character.' : '';
  }

  function renderGateUnits() {
    const oldUnit = gateUnit.value;
    const ids = [...new Set(slotsInput.value.split(/[\r\n|]+/).map(baseId).filter(id => idPattern.test(id)))];
    gateUnit.replaceChildren(...ids.map(id => new Option(characters.get(id)?.name ?? id, id)));
    gateUnit.disabled = !ids.length;
    if (ids.includes(oldUnit)) gateUnit.value = oldUnit;
    renderGateAbilities();
  }

  function setModeFields() {
    const isRaid = mode.value === 'raid';
    element('raid-confirm').hidden = !isRaid;
    element('raid-eligible').required = isRaid;
  }

  function setEditing(template) {
    editingId = template?.id ?? null;
    element('template-title').textContent = editingId ? 'Edit your team' : 'Build your own team';
    if (editingId) element('template-editor').open = true;
    element('save-template').textContent = editingId ? 'Update template' : 'Save template';
    element('cancel-edit').hidden = !editingId;
    element('team-name').value = template?.name ?? '';
    slotsInput.value = template?.slots.map(slot => slot.join(' | ')).join('\n') ?? '';
    abilityGates = Array.isArray(template?.abilityGates) ? [...template.abilityGates] : [];
    if (template) {
      mode.value = template.mode;
      element('team-stars').value = template.gates.stars;
      element('team-gear').value = template.gates.gear;
      element('team-relic').value = template.gates.relic;
      element('ability-gates').open = true;
    }
    element('raid-eligible').checked = false;
    setModeFields();
    renderGateUnits();
    renderGates();
  }

  function renderUnitSearch() {
    const query = element('unit-search').value.trim().toUpperCase();
    const matches = element('unit-results');
    matches.replaceChildren();
    if (!roster || !query) return;
    for (const [id, unit] of [...roster].filter(([key, entry]) =>
      key.includes(query) || entry.name?.toUpperCase().includes(query)).slice(0, 8)) {
      const row = addText('li', '', matches);
      const label = unit.name && unit.name !== id ? `${unit.name} (${id})` : id;
      const choose = addText('button', label, row);
      choose.type = 'button';
      choose.addEventListener('click', () => {
        slotsInput.value = [slotsInput.value.trim(), id].filter(Boolean).join('\n');
        renderGateUnits();
      });
    }
    if (!matches.childElementCount) addText('li', 'No matching units.', matches);
  }

  function persist(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      templates = next;
      return true;
    } catch {
      element('template-status').textContent = 'Browser storage is unavailable.';
      return false;
    }
  }

  function render() {
    const selectedTier = view.value === 'raid' ? raidTiers[Number(tier.value)] : null;
    element('raid-details').hidden = !selectedTier;
    const container = element('team-results');
    const plan = element('team-plan');
    const farming = element('farming-priorities');
    container.replaceChildren();
    plan.replaceChildren();
    farming.replaceChildren();
    const references = element('roster-fits');
    references.replaceChildren();
    element('roster-fit-panel').hidden = true;
    if (!roster) {
      plan.textContent = 'Load a roster to evaluate your team templates.';
      return;
    }
    const results = templates.filter(template => template.mode === view.value)
      .map(template => evaluateTeam(template, roster, selectedTier, undefined, abilities))
      .sort((a, b) => b.ready / b.slots.length - a.ready / a.slots.length || b.equipped - a.equipped);
    const examples = grandArenaReferences(view.value);
    if (examples.length) {
      element('roster-fit-panel').hidden = false;
      const matches = rankRosterFits([...examples.map(template => evaluateTeam(template, roster)), ...results]);
      const label = id => roster.get(id)?.name ?? characters.get(id)?.name ?? id;
      for (const [index, match] of matches.slice(0, 6).entries()) {
        const card = addText('article', '', references);
        card.className = 'team-card';
        addText('h3', match.template.name, card);
        const ready = match.ready === match.slots.length;
        addText('p', ready ? (index === 0 ? 'Best fit from these options' : 'Ready to try') :
          `${match.ready} of ${match.slots.length} spots filled. Build toward this team.`, card);
        if (match.template.why) addText('p', match.template.why, card);
        const list = addText('ol', '', card);
        match.slots.forEach(([preferred], slot) => {
          const assigned = match.assignment[slot];
          const target = label(preferred.id);
          const prefix = slot === 0 ? 'Leader: ' : '';
          addText('li', assigned
            ? `${prefix}${label(assigned.id)}${assigned.id !== preferred.id ? ` instead of ${target}` : ''}`
            : `${prefix}${target} — ${preferred.gaps.join(', ') || 'needed in another spot'}`, list);
        });
        addText('p', `Reference lineup: ${match.slots.map(([choice]) => label(choice.id)).join(', ')}`, card);
        if (match.template.source) addText('a', 'Why these characters work together', card).href = match.template.source;
      }
    }
    if (!results.length) {
      plan.textContent = examples.length ? 'Start with a team below, or save your own team to compare it.' :
        'Save a team for this game mode to compare it with your roster.';
      return;
    }
    const { teams: selected, complete } = selectTeams(results, roster, selectedTier, abilities);
    const selectionByName = new Map(selected.map(result => [result.template.id, result]));
    const message = `${selected.length} ready ${selected.length === 1 ? 'squad' : 'squads'} with no unit conflicts.`;
    const score = selectedTier ? ` Score ceiling up to ${(selected.length * selectedTier.points).toLocaleString()}.` : '';
    plan.textContent = `${message}${score}${complete ? '' : ' Planning stopped at the search limit.'}`;
    const priorities = farmingPriorities(results, roster, selectedTier, abilities);
    for (const priority of priorities.slice(0, 10)) {
      const name = priority.current?.name ?? priority.id;
      const requirements = priority.current ? priority.gaps.join(', ') :
        `Unlock to ${priority.stars} stars, Gear ${priority.gear}${priority.relic ? `, Relic ${priority.relic}` : ''}`;
      addText('li', `${name} · ${requirements} · Completes ${priority.unlocked.join(', ')}`, farming);
    }
    if (!priorities.length) addText('li', 'No single-character investment completes a template in this view.', farming);
    for (const result of results) {
      const { template, slots, ready } = result;
      const selectedResult = selectionByName.get(template.id);
      const suggested = selectedResult ?? result;
      const card = document.createElement('article');
      card.className = 'team-card';
      addText('h3', template.name, card);
      const badge = selectedResult ? ' · In plan' : '';
      const percent = Math.round(ready / slots.length * 100);
      const knownMods = suggested.assignment.filter(choice => choice?.unit.mods != null);
      const coverage = knownMods.length ? ` · ${suggested.equipped} equipped mods across ${knownMods.length} matched units` : '';
      addText('p', `${percent}% ready · ${ready}/${slots.length} slots${badge}${coverage}`, card);
      const list = addText('ol', '', card);
      slots.forEach((choices, index) => {
        const assignment = suggested.assignment[index];
        const describe = choice => {
          const name = choice.unit?.name ?? choice.id;
          const modCount = choice.unit?.mods;
          if (choice.gaps.length) return `${name} (${choice.gaps.join(', ')})`;
          return `${name} (${modCount == null ? 'mod count unavailable' : `${modCount}/6 mods`})`;
        };
        const detail = choices.filter(choice => choice.id !== assignment?.id).map(describe).join(' / ');
        const label = assignment ? describe(assignment) : 'Unfilled';
        addText('li', detail ? `${label} · Choices ${detail}` : label, list);
      });
      if (template.abilityGates?.length) {
        const details = addText('details', '', card);
        addText('summary', 'Saved ability requirements', details);
        const requirements = addText('ul', '', details);
        for (const gate of template.abilityGates) addText('li', gateLabel(gate), requirements);
      }
      const edit = addText('button', 'Edit template', card);
      edit.type = 'button';
      edit.setAttribute('aria-label', `Edit ${template.name} template`);
      edit.addEventListener('click', () => {
        setEditing(template);
        element('template-status').textContent = '';
        element('team-name').focus();
      });
      const remove = addText('button', 'Remove template', card);
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${template.name} template`);
      remove.addEventListener('click', () => {
        if (!persist(templates.filter(entry => entry.id !== template.id))) return;
        if (editingId === template.id) setEditing(null);
        render();
      });
      container.append(card);
    }
  }

  lookup.addEventListener('submit', async event => {
    event.preventDefault();
    const button = lookup.querySelector('button');
    if (button.disabled) return;
    const allyCode = allyCodeInput.value.replace(/[\s-]/g, '');
    if (!allyCodePattern.test(allyCode)) {
      status.textContent = 'Enter nine digits from 1 to 9.';
      return;
    }
    roster = null;
    element('suggested-squads').hidden = true;
    render();
    renderUnitSearch();
    status.textContent = 'Loading roster from Comlink…';
    button.disabled = true;
    try {
      const response = await fetch(`/api/player?allyCode=${allyCode}`);
      const player = await response.json();
      if (!response.ok) throw new Error(player.error);
      if (!Array.isArray(player.roster)) throw new Error('Comlink did not include a roster.');
      const optionalCatalog = path => fetch(path).then(async response =>
        response.ok ? response.json() : null).catch(() => null);
      const [builds, catalog] = await Promise.all([
        optionalCatalog('/api/character-builds'),
        optionalCatalog('/api/abilities'),
      ]);
      characters = new Map((builds?.characters ?? []).map(character => [character.id, character]));
      abilities = new Map((catalog?.abilities ?? []).map(definition => [definition.id, definition]));
      renderGateUnits();
      renderGates();
      suggestions = Array.isArray(builds?.suggestedSquads) ? builds.suggestedSquads : [];
      element('game-suggestions').replaceChildren(...suggestions.map((squad, index) => new Option(squad.name, index)));
      element('suggested-squads').hidden = !suggestions.length;
      roster = new Map(player.roster.filter(unit => typeof unit.id === 'string').flatMap(unit => {
        const id = baseId(unit.id);
        if (characters.size && !characters.has(id)) return [];
        const character = characters.get(id);
        return [[id, { ...unit, name: character?.name, skillIds: character?.skillIds }]];
      }));
      const currentUrl = new URL(location.href);
      currentUrl.searchParams.set('allyCode', allyCode);
      history.replaceState(null, '', currentUrl);
      element('team-loadouts').href = `/loadouts?allyCode=${allyCode}`;
      element('dedicated-raid-tool').href = `/raids?allyCode=${allyCode}`;
      try { localStorage.setItem(allyCodeKey, allyCode); } catch {}
      status.textContent = `${player.name || allyCode} · ${roster.size} ${characters.size ? 'characters' : 'roster units · character metadata unavailable'} · Comlink snapshot`;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
      render();
      renderUnitSearch();
    }
  });

  mode.addEventListener('change', setModeFields);
  slotsInput.addEventListener('input', renderGateUnits);
  gateUnit.addEventListener('change', renderGateAbilities);
  gateAbility.addEventListener('change', () => renderGateLevel(true));
  addGate.addEventListener('click', () => {
    const unitId = gateUnit.value;
    const skillId = gateAbility.value;
    const definition = abilities.get(skillId);
    const minimumLevel = gateLevel.valueAsNumber;
    if (!characters.get(unitId)?.skillIds?.includes(skillId) || !definition || !gateLevel.checkValidity() || !Number.isInteger(minimumLevel)) {
      gateStatus.textContent = 'Choose a character, ability, and valid minimum level.';
      return;
    }
    abilityGates = abilityGates.filter(gate => gate.unitId !== unitId || gate.skillId !== skillId);
    abilityGates.push({ unitId, skillId, minimumLevel });
    renderGates();
    gateStatus.textContent = 'Requirement ready to save with this template.';
  });
  element('cancel-edit').addEventListener('click', () => {
    setEditing(null);
    element('template-status').textContent = '';
    element('team-name').focus();
  });
  element('use-suggestion').addEventListener('click', () => {
    const suggestion = suggestions[Number(element('game-suggestions').value)];
    if (!suggestion) return;
    element('team-name').value = suggestion.name.slice(0, 80);
    slotsInput.value = suggestion.units.join('\n');
    renderGateUnits();
    element('team-mode').focus();
  });
  view.addEventListener('change', render);
  tier.addEventListener('change', render);
  element('unit-search').addEventListener('input', renderUnitSearch);
  element('template-form').addEventListener('submit', event => {
    event.preventDefault();
    const feedback = element('template-status');
    try {
      const name = element('team-name').value.trim();
      if (!name) throw new Error('Enter a squad name.');
      const slots = parseSlots(slotsInput.value, mode.value);
      const gates = {
        stars: Number(element('team-stars').value),
        gear: Number(element('team-gear').value),
        relic: Number(element('team-relic').value),
      };
      const unitIds = new Set(slots.flat());
      const detachedGate = abilityGates.find(gate => !unitIds.has(gate.unitId));
      if (detachedGate) throw new Error(`Add ${detachedGate.unitId} to a slot or remove their ability requirement.`);
      const template = { id: editingId ?? crypto.randomUUID(), name, mode: mode.value, gates, slots };
      if (abilityGates.length) template.abilityGates = [...abilityGates];
      const next = editingId ? templates.map(entry => entry.id === editingId ? template : entry) : [...templates, template];
      if (!persist(next)) return;
      feedback.textContent = `Saved ${name}.`;
      view.value = mode.value;
      setEditing(null);
      render();
    } catch (error) {
      feedback.textContent = error.message;
    }
  });
  lookup.requestSubmit();
}

if (typeof document !== 'undefined') startPlanner();
