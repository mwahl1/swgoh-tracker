import { raidDefinitions } from './raid-planner.js';

const keyPrefix = 'swgoh-tracker:raid-history:v1:';
const maxRuns = 50;

function validRun(run) {
  const raid = raidDefinitions.find(raid => raid.id === run?.raidId);
  const cap = raid?.tiers[run.tier]?.cap;
  return Number.isInteger(cap) && Number.isSafeInteger(run.score) && run.score >= 0 && run.score <= cap &&
    typeof run.observedAt === 'string' && Number.isFinite(Date.parse(run.observedAt)) &&
    typeof run.patch === 'string' && run.patch.length > 0 && run.patch.length <= 80 &&
    Array.isArray(run.team) && run.team.length >= 1 && run.team.length <= (raid.maxSquadSize ?? 5) &&
    run.team.every(unit => typeof unit?.unitId === 'string' && /^[A-Z0-9_]{1,128}$/.test(unit.unitId)) &&
    new Set(run.team.map(unit => unit.unitId)).size === run.team.length;
}

export function readRaidHistory(storage, allyCode) {
  const entries = JSON.parse(storage.getItem(keyPrefix + allyCode) ?? '[]');
  if (!Array.isArray(entries) || entries.length > maxRuns || !entries.every(validRun)) {
    throw new Error('Saved raid scores are unavailable on this browser.');
  }
  return entries;
}

export function recordRaidScore(storage, allyCode, { raidId, lineup, tier, score, patch, observedAt = new Date().toISOString() }) {
  if (!/^[1-9]{9}$/.test(allyCode)) throw new Error('Choose a valid ally code.');
  const run = {
    raidId, tier, score, observedAt, patch: patch.trim() || 'Personal history',
    team: lineup.map(unitId => ({ unitId })), provider: 'Personal run log',
  };
  if (!validRun(run)) throw new Error('Enter a valid lineup, tier, and score at or below the tier cap.');
  const entries = [run, ...readRaidHistory(storage, allyCode)].slice(0, maxRuns);
  storage.setItem(keyPrefix + allyCode, JSON.stringify(entries));
  return entries;
}
