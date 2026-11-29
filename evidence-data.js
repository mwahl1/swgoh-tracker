import { raidDefinitions } from './raid-planner.js';

export const evidenceModes = Object.freeze({
  general: 'General',
  gac3: 'Grand Arena 3v3',
  gac5: 'Grand Arena 5v5',
  tw: 'Territory War',
  tb: 'Territory Battle',
  raid: 'Raid',
  arena: 'Arena',
  conquest: 'Conquest',
  custom: 'Custom',
});

const slots = ['square', 'arrow', 'diamond', 'triangle', 'circle', 'cross'];
const requiredScope = 'mod-profiles:view';
const raidScope = 'raid-runs:view';
const maxRecords = 10000;

function fail(path, message) {
  throw new Error(`${path} · ${message}`);
}

function object(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(path, 'Expected an object.');
  return value;
}

function string(value, path, length = 120) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > length) {
    fail(path, `Expected text of 1 to ${length} characters.`);
  }
  return value.trim();
}

function list(value, path, max) {
  if (!Array.isArray(value) || value.length > max) fail(path, `Expected a list with at most ${max} entries.`);
  return value;
}

function timestamp(value, path) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) {
    fail(path, 'Expected a UTC timestamp such as YYYY-MM-DDTHH:mm:ssZ.');
  }
  const expected = value.includes('.') ? value : value.replace(/Z$/, '.000Z');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== expected) fail(path, 'Invalid calendar timestamp.');
  return expected;
}

function percent(value, path) {
  if (value === undefined) return null;
  if (!Number.isFinite(value) || value < 0 || value > 100) fail(path, 'Expected a percentage between 0 and 100.');
  return value;
}

function httpsUrl(value, path) {
  const urlText = string(value, path, 2048);
  const url = URL.canParse(urlText) ? new URL(urlText) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) fail(path, 'Expected an HTTPS URL without credentials.');
  return url.href;
}

function normalizeSource(value) {
  const source = object(value, 'source');
  const provider = string(source.provider, 'source.provider');
  const url = httpsUrl(source.url, 'source.url');
  const permission = object(source.permission, 'source.permission');
  const reference = string(permission.reference, 'source.permission.reference', 500);
  const scopes = list(permission.scopes, 'source.permission.scopes', 20)
    .map((scope, index) => string(scope, `source.permission.scopes[${index}]`, 80));
  if (!scopes.includes(requiredScope) && !scopes.includes(raidScope)) fail('source.permission.scopes', `Include ${requiredScope} or ${raidScope}.`);
  return { provider, url, permission: { reference, scopes: [...new Set(scopes)] } };
}

function optionalList(value, path, count, item) {
  if (value === undefined) return [];
  return list(value, path, count).map((entry, index) => item(entry, `${path}[${index}]`));
}

function character(value, path) {
  const data = object(value, path);
  const unitId = string(data.unitId, `${path}.unitId`, 80).toUpperCase();
  if (!/^[A-Z0-9_]+$/.test(unitId)) fail(`${path}.unitId`, 'Expected a base unit ID.');
  const unitName = data.unitName === undefined ? null : string(data.unitName, `${path}.unitName`);
  return { unitId, unitName };
}

function observedTime(value, path, exportedAt) {
  const observedAt = timestamp(value, path);
  if (observedAt > exportedAt) fail(path, 'Observation cannot occur after the export.');
  return observedAt;
}

function normalizeRecord(value, path, exportedAt) {
  const record = object(value, path);
  const label = string(record.label, `${path}.label`);
  const mode = record.mode;
  if (typeof mode !== 'string' || !Object.hasOwn(evidenceModes, mode)) fail(`${path}.mode`, 'Unsupported game mode.');
  const season = record.season === null ? null : string(record.season, `${path}.season`, 80);
  const cohort = object(record.cohort, `${path}.cohort`);
  const cohortLabel = string(cohort.label, `${path}.cohort.label`);
  const league = cohort.league === undefined ? null : string(cohort.league, `${path}.cohort.league`, 80);
  const sampleSize = record.sampleSize;
  if (!Number.isSafeInteger(sampleSize) || sampleSize < 1) fail(`${path}.sampleSize`, 'Expected a positive integer denominator.');
  const observedAt = observedTime(record.observedAt, `${path}.observedAt`, exportedAt);

  const sets = optionalList(record.sets, `${path}.sets`, 3, (value, key) => {
    const set = object(value, key);
    if (!Number.isInteger(set.pieces) || set.pieces < 2 || set.pieces > 6) fail(`${key}.pieces`, 'Expected 2 to 6 pieces.');
    return { name: string(set.name, `${key}.name`), pieces: set.pieces };
  });
  if (sets.reduce((total, set) => total + set.pieces, 0) > 6) fail(`${path}.sets`, 'A build can use at most six pieces.');

  const primaries = optionalList(record.primaries, `${path}.primaries`, 24, (value, key) => {
    const primary = object(value, key);
    if (!slots.includes(primary.slot)) fail(`${key}.slot`, 'Unsupported mod slot.');
    return {
      slot: primary.slot, stat: string(primary.stat, `${key}.stat`),
      observedPercent: percent(primary.observedPercent, `${key}.observedPercent`),
    };
  });
  const secondaries = optionalList(record.secondaries, `${path}.secondaries`, 24, string);
  const targets = optionalList(record.targets, `${path}.targets`, 32, (value, key) => {
    const target = object(value, key);
    if (!Number.isFinite(target.value) || target.value < 0) fail(`${key}.value`, 'Expected a finite nonnegative number.');
    return { stat: string(target.stat, `${key}.stat`), value: target.value, unit: string(target.unit, `${key}.unit`, 80) };
  });
  const usagePercent = percent(record.usagePercent, `${path}.usagePercent`);
  return {
    ...character(record, path), label, mode, season, cohort: { label: cohortLabel, league },
    sampleSize, observedAt, sets, primaries, secondaries, targets, usagePercent,
  };
}

function normalizeRaidRun(value, path, exportedAt) {
  const run = object(value, path);
  const raidId = string(run.raidId, `${path}.raidId`, 80);
  const raid = raidDefinitions.find(definition => definition.id === raidId);
  if (!raid) fail(`${path}.raidId`, 'Unsupported raid.');
  const { tier, score } = run;
  if (!Number.isInteger(tier) || !raid.tiers[tier]) fail(`${path}.tier`, `Expected a tier from 0 to ${raid.tiers.length - 1}.`);
  if (!Number.isSafeInteger(score) || score < 0) fail(`${path}.score`, 'Expected an observed score of zero or above.');
  const patch = string(run.patch, `${path}.patch`, 80);
  const observedAt = observedTime(run.observedAt, `${path}.observedAt`, exportedAt);
  const squadSize = raid.maxSquadSize ?? 5;
  const team = list(run.team, `${path}.team`, squadSize).map((unit, index) => character(unit, `${path}.team[${index}]`));
  if (!team.length || new Set(team.map(unit => unit.unitId)).size !== team.length) {
    fail(`${path}.team`, `Expected one to ${squadSize} distinct squad members.`);
  }
  const evidenceUrl = run.evidenceUrl === undefined ? null : httpsUrl(run.evidenceUrl, `${path}.evidenceUrl`);
  const notes = run.notes === undefined ? null : string(run.notes, `${path}.notes`, 1000);
  return { raidId, tier, score, patch, observedAt, team, evidenceUrl, notes };
}

function scopedRecords(bundle, path, scope, source, normalize) {
  if (bundle[path] === undefined) return [];
  if (!source.permission.scopes.includes(scope)) fail('source.permission.scopes', `Include ${scope} to import ${path}.`);
  return list(bundle[path], path, maxRecords).map((record, index) => normalize(record, `${path}[${index}]`, bundle.exportedAt));
}

export function normalizeEvidenceBundle(value) {
  const bundle = object(value, 'export');
  if (bundle.schemaVersion !== 1) fail('schemaVersion', 'Only version 1 is supported.');
  const source = normalizeSource(bundle.source);
  const exportedAt = timestamp(bundle.exportedAt, 'exportedAt');
  if (bundle.records === undefined && bundle.raidRuns === undefined) fail('export', 'Include records or raidRuns.');
  const dated = { ...bundle, exportedAt };
  const records = scopedRecords(dated, 'records', requiredScope, source, normalizeRecord);
  const raidRuns = scopedRecords(dated, 'raidRuns', raidScope, source, normalizeRaidRun);
  const seen = new Set();
  for (const [index, record] of records.entries()) {
    const identity = JSON.stringify([
      record.unitId, record.label, record.mode, record.season, record.cohort.label, record.cohort.league, record.observedAt,
    ]);
    if (seen.has(identity)) fail(`records[${index}]`, 'Found a duplicate evidence record.');
    seen.add(identity);
  }
  const seenRuns = new Set();
  for (const [index, run] of raidRuns.entries()) {
    const identity = JSON.stringify([run.raidId, run.tier, run.score, run.patch, run.observedAt, run.team.map(unit => unit.unitId), run.evidenceUrl]);
    if (seenRuns.has(identity)) fail(`raidRuns[${index}]`, 'Found a duplicate raid run.');
    seenRuns.add(identity);
  }
  return { schemaVersion: 1, source, exportedAt, records, raidRuns };
}

export function filterRaidRuns(runs, { query = '', raidId, tier, patch } = {}) {
  const search = query.trim().toLowerCase();
  return runs.filter(run =>
    (!raidId || run.raidId === raidId) &&
    (tier === undefined || run.tier === tier) &&
    (!patch || run.patch === patch) &&
    (!search || run.team.some(unit => [unit.unitId, unit.unitName].some(value => value?.toLowerCase().includes(search)))));
}

export function filterEvidenceRecords(records, { query = '', mode, cohort, season } = {}) {
  const search = query.trim().toLowerCase();
  return records.filter(record =>
    (!mode || record.mode === mode) &&
    (!cohort || record.cohort.label === cohort) &&
    (season === undefined || record.season === season) &&
    (!search || [record.unitId, record.unitName, record.label].some(value => value?.toLowerCase().includes(search))));
}
