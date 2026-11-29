// L22-foreach: `foreach SOURCE as PATTERNS (INIT; UPDATE; EXTRACT)` (jq 1.8.2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('yields the state after each update', () => {
  assert.deepEqual(run('foreach .[] as $x (0; . + $x)', [1, 2, 3]), [1, 3, 6]);
  assert.deepEqual(run('[foreach .[] as $p (0; . + $p[0] - $p[1])]', [[2, 1], [5, 3], [6, 4]]), [[1, 3, 5]]);
  assert.deepEqual(run('[foreach .[] / .[] as $i (0; . + $i)]', [1, 2]), [[1, 3, 3.5, 4.5]]);
  assert.deepEqual(run('[foreach .[] as $x (0; . + $x) as $x | $x]', [1, 2]), [[1, 3]]);
});

test('the source re-runs for each INIT output', () => {
  assert.deepEqual(run('[foreach .[] as $x (0, 1; . + $x)]', [1, 2, 3]), [[1, 3, 6, 2, 4, 7]]);
  assert.deepEqual(run('[foreach .[] as $x (empty; . + $x)]', [1, 2]), [[]]);
  assert.deepEqual(run('[foreach empty as $x (0; . + $x)]', [1, 2]), [[]]);
});

test('every update output becomes the state', () => {
  assert.deepEqual(run('[foreach .[] as $x (0; (., . + $x))]', [1, 2, 3]), [[0, 1, 1, 3, 3, 6]]);
  assert.deepEqual(run('[foreach .[] as $x (0; empty)]', [1, 2]), [[]]);
  assert.deepEqual(run('[foreach .[] as $x (0; if $x == 2 then empty else . + $x end)]', [1, 2, 3]), [[1, 3]]);
});

test('EXTRACT runs on the state with the pattern bound', () => {
  assert.deepEqual(run('[foreach .[] as $x (0; . + $x; $x)]', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('[foreach .[] as $x (0; . + $x; . * 10)]', [1, 2, 3]), [[10, 30, 60]]);
  assert.deepEqual(run('[foreach .[] as $x (0; . + $x; [$x, .])]', [1, 2, 3]), [[[1, 1], [2, 3], [3, 6]]]);
  assert.deepEqual(run('[foreach .[] as $x (0; . + $x; empty)]', [1, 2]), [[]]);
  assert.deepEqual(run('[foreach .[] as $x (0; . + $x; (., .))]', [1, 2]), [[1, 1, 3, 3]]);
});

test('errors propagate', () => {
  fails('[foreach .[] as $x (0; . + $x; if . > 3 then error else . end)]', [1, 2, 3], 6);
  fails('[foreach .[] as $x (0; . + $x[0]; .)]', [1, 2, 3], 'Cannot index number with number (0)');
});
