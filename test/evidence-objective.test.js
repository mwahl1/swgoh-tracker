import assert from 'node:assert/strict';
import test from 'node:test';
import { evidenceObjective } from '../evidence-objective.js';

const catalog = { sets: [{ id: '1', requiredPieces: 2 }, { id: '4', requiredPieces: 4 }] };
const record = {
  sets: [{ name: 'Speed', pieces: 4 }, { name: 'Health', pieces: 2 }],
  primaries: [{ slot: 'arrow', stat: 'Speed' }, { slot: 'arrow', stat: 'Health%' }],
  secondaries: ['Speed', 'Tenacity %', 'Flat unknown'],
};

test('maps verified set sizes and primary alternatives without collapsing flat and percent stats', () => {
  assert.deepEqual(evidenceObjective({ ...record, secondaries: ['Speed', 'Tenacity %', 'Health', 'Health%'] }, catalog), {
    sets: [{ modSetId: '4', quantity: 1 }, { modSetId: '1', quantity: 1 }],
    primaries: [{ slot: 3, stat: [5, 55] }],
    secondaries: [5, 18, 1, 55],
  });
});

test('rejects unknown stat labels and incomplete or overfilled set layouts', () => {
  assert.throws(() => evidenceObjective(record, catalog), /unknown stat/);
  assert.throws(() => evidenceObjective({ ...record, secondaries: ['Speed %'] }, catalog), /unknown stat/);
  assert.throws(() => evidenceObjective({ ...record, sets: [{ name: 'Speed', pieces: 2 }] }, catalog), /complete in-game set/);
  assert.throws(() => evidenceObjective({ ...record, sets: [{ name: 'Speed', pieces: 8 }] }, catalog), /six mod slots/);
});
