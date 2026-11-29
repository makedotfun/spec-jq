// L61-bsearch: bsearch(x) over jq's total order, the insertion point as -1 - i, and jq's message
// for an input that is not an array.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('finds an element and reports the insertion point otherwise', () => {
  assert.deepEqual(run('bsearch(4)', [1, 2, 4, 5]), [2]);
  assert.deepEqual(run('bsearch(3)', [1, 2, 4, 5]), [-3]);
  assert.deepEqual(run('bsearch(0)', [1, 2, 4, 5]), [-1]);
  assert.deepEqual(run('bsearch(6)', [1, 2, 4, 5]), [-5]);
  assert.deepEqual(run('bsearch(1)', []), [-1]);
  assert.deepEqual(run('bsearch(1)', [1]), [0]);
  assert.deepEqual(run('bsearch(0)', [1]), [-1]);
  assert.deepEqual(run('bsearch(2)', [1]), [-2]);
});

test('returns the first equal element its probes find', () => {
  assert.deepEqual(run('bsearch(2)', [1, 2, 2, 3]), [2]);
  assert.deepEqual(run('bsearch(2)', [1, 2, 2, 2, 3]), [2]);
  assert.deepEqual(run('bsearch(2)', [2, 2, 2]), [1]);
});

test('searches strings, nulls and mixed types in jq order', () => {
  assert.deepEqual(run('bsearch("a")', ['a', 'b', 'c']), [0]);
  assert.deepEqual(run('bsearch("bb")', ['a', 'b', 'c']), [-3]);
  assert.deepEqual(run('bsearch(null)', [null, false, 1, 'a']), [0]);
  assert.deepEqual(run('bsearch(true)', [null, false, 1, 'a']), [-3]);
  assert.deepEqual(run('bsearch([1])', [[0], [1], [2]]), [1]);
  assert.deepEqual(run('bsearch(1)', [null, 1]), [1]);
});

test('answers the binary search even on an unsorted array', () => {
  assert.deepEqual(run('bsearch(2)', [3, 1, 2]), [2]);
  assert.deepEqual(run('bsearch("a")', ['b', 'a']), [1]);
});

test('errors on a non-array input', () => {
  fails('bsearch(1)', 1, 'number (1) cannot be searched from');
  fails('bsearch(1)', null, 'null (null) cannot be searched from');
  fails('bsearch(1)', { a: 1 }, 'object ({"a":1}) cannot be searched from');
  fails('bsearch(1)', 'abc', 'string ("abc") cannot be searched from');
  assert.deepEqual(run('try bsearch(1) catch .', 1), ['number (1) cannot be searched from']);
});
