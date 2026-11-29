import assert from 'node:assert/strict';
import test from 'node:test';
import { filterEvidenceRecords, filterRaidRuns, normalizeEvidenceBundle } from '../evidence-data.js';

function bundle() {
  return {
    schemaVersion: 1,
    source: {
      provider: 'Example evidence provider',
      url: 'https://example.com/export',
      permission: { reference: 'Test agreement', scopes: ['mod-profiles:view'] },
    },
    exportedAt: '2026-11-28T19:00:00Z',
    records: [{
      unitId: 'HERMITYODA',
      unitName: 'Hermit Yoda',
      label: 'Four-piece set build',
      mode: 'gac5',
      season: '85',
      cohort: { label: 'League sample', league: 'Kyber' },
      sampleSize: 100,
      observedAt: '2026-11-28T18:00:00Z',
      sets: [{ name: 'Speed', pieces: 4 }],
      primaries: [{ slot: 'arrow', stat: 'Speed', observedPercent: 75 }],
      secondaries: ['Speed'],
      targets: [{ stat: 'Speed', value: 300, unit: 'points' }],
      usagePercent: 60,
    }],
  };
}

test('normalizes source, scope, sample size, observation time and only provided fields', () => {
  const input = bundle();
  input.records.push({
    ...input.records[0], label: 'Alternate', sets: undefined, targets: undefined, usagePercent: undefined,
  });
  const evidence = normalizeEvidenceBundle(input);
  assert.equal(evidence.source.permission.reference, 'Test agreement');
  assert.equal(evidence.records[0].observedAt, '2026-11-28T18:00:00.000Z');
  assert.equal(evidence.records[0].sampleSize, 100);
  assert.equal(evidence.records[0].primaries[0].observedPercent, 75);
  assert.deepEqual(evidence.records[1].sets, []);
  assert.deepEqual(evidence.records[1].targets, []);
  assert.equal(evidence.records[1].usagePercent, null);
});

test('rejects unsupported schema and URLs unsafe for source links', () => {
  for (const url of ['javascript:alert(1)', 'http://example.com', 'https://foo:pass@example.com']) {
    const input = bundle();
    input.source.url = url;
    assert.throws(() => normalizeEvidenceBundle(input), /HTTPS URL/);
  }
  assert.throws(() => normalizeEvidenceBundle({ ...bundle(), schemaVersion: 2 }), /version 1/);
});

test('requires permission scope, evidence denominator, and valid chronological timestamps', () => {
  const denied = bundle();
  denied.source.permission.scopes = ['teams:view'];
  assert.throws(() => normalizeEvidenceBundle(denied), /mod-profiles:view/);
  for (const overrides of [
    { sampleSize: 0 }, { sampleSize: '100' }, { observedAt: '2026-02-30T18:00:00Z' },
    { observedAt: '2026-11-29T18:00:00Z' }, { season: undefined },
  ]) {
    const input = bundle();
    Object.assign(input.records[0], overrides);
    assert.throws(() => normalizeEvidenceBundle(input), /records\[0\]/);
  }
});

test('keeps separate cohorts and alt builds, rejects duplicate evidence and invalid recommendations', () => {
  const input = bundle();
  input.records.push({ ...input.records[0] });
  assert.throws(() => normalizeEvidenceBundle(input), /duplicate/);
  input.records[1].cohort = { label: 'Other league' };
  assert.equal(normalizeEvidenceBundle(input).records.length, 2);
  for (const overrides of [
    { usagePercent: 101 }, { sets: [{ name: 'Speed', pieces: 6 }, { name: 'Health', pieces: 2 }] },
    { primaries: [{ slot: 'unknown', stat: 'Health' }] }, { targets: [{ stat: 'Speed', value: '300', unit: 'points' }] },
  ]) {
    const invalid = bundle();
    Object.assign(invalid.records[0], overrides);
    assert.throws(() => normalizeEvidenceBundle(invalid), /records\[0\]/);
  }
});

test('filters by roster ID/name, mode, cohort and season without changing records', () => {
  const input = bundle();
  input.records.push({
    ...input.records[0], unitId: 'BOSSK', unitName: 'Bossk', mode: 'raid', season: null, cohort: { label: 'Raid logs' },
  });
  const { records } = normalizeEvidenceBundle(input);
  assert.equal(filterEvidenceRecords(records, { query: 'yoda', mode: 'gac5', cohort: 'League sample', season: '85' }).length, 1);
  assert.equal(filterEvidenceRecords(records, { query: 'HERMITYODA' }).length, 1);
  assert.equal(filterEvidenceRecords(records, { mode: 'raid', season: null })[0].unitId, 'BOSSK');
  assert.equal(filterEvidenceRecords(records, { mode: 'raid', season: '85' }).length, 0);
  assert.equal(filterEvidenceRecords(records).length, 2);
});

function raidBundle() {
  const input = bundle();
  delete input.records;
  input.source.permission.scopes = ['raid-runs:view'];
  input.raidRuns = [{
    raidId: 'droid-destruction',
    tier: 1,
    score: 350000,
    patch: '2026-11-24',
    observedAt: '2026-11-28T18:01:00Z',
    team: [{ unitId: 'SAMPLE_LEADER', unitName: 'Fixture leader' }, { unitId: 'SAMPLE_ALLY' }],
    evidenceUrl: 'https://example.com/run',
  }];
  return input;
}

test('imports raid-only evidence in squad order and preserves the observed score', () => {
  const input = raidBundle();
  input.raidRuns.push({ ...input.raidRuns[0], raidId: 'order-66', tier: 5 });
  const { records, raidRuns } = normalizeEvidenceBundle(input);
  assert.deepEqual(records, []);
  assert.deepEqual(raidRuns[0].team.map(unit => unit.unitId), ['SAMPLE_LEADER', 'SAMPLE_ALLY']);
  assert.equal(raidRuns[0].score, 350000);
  assert.equal(filterRaidRuns(raidRuns, { query: 'fixture', raidId: 'order-66', tier: 5, patch: '2026-11-24' }).length, 1);
  assert.equal(filterRaidRuns(raidRuns, { tier: 0 }).length, 0);
});

test('requires raid scope and rejects impossible fields, reused units, and duplicate runs', () => {
  for (const invalid of [
    { tier: 8 }, { score: -1 }, { patch: '' }, { raidId: 'unknown-raid' },
    { team: [{ unitId: 'SAMPLE' }, { unitId: 'sample' }] }, { evidenceUrl: 'javascript:alert(1)' },
  ]) {
    const input = raidBundle();
    Object.assign(input.raidRuns[0], invalid);
    assert.throws(() => normalizeEvidenceBundle(input), /raidRuns\[0\]/);
  }
  const duplicate = raidBundle();
  duplicate.raidRuns.push({ ...duplicate.raidRuns[0] });
  assert.throws(() => normalizeEvidenceBundle(duplicate), /duplicate raid run/);
  const missingScope = raidBundle();
  missingScope.source.permission.scopes = ['mod-profiles:view'];
  assert.throws(() => normalizeEvidenceBundle(missingScope), /raid-runs:view/);
});
