import assert from 'node:assert/strict';
import { trimRoadEnds } from '../src/world/roadMarkings.ts';
assert.deepEqual(trimRoadEnds([0, 0, 30, 0], 9), [9, 0, 21, 0]);
assert.deepEqual(trimRoadEnds([0, 0, 10, 0, 10, 20], 5), [5, 0, 10, 0, 10, 15]);
assert.deepEqual(trimRoadEnds([0, 0, 10, 0], 5), []);
assert.deepEqual(trimRoadEnds([0, 0, 0, 0], 1), []);
assert.deepEqual(trimRoadEnds([0, 0, 0, 0, 20, 0], 5), [5, 0, 15, 0]);
assert.deepEqual(trimRoadEnds([0, 0, NaN, 0], 1), []);
console.log('Road marking geometry: all tests passed.');
