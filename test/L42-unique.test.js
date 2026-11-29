// L42-unique: unique and unique_by(f).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('unique sorts and drops duplicates, keeping the first', () => {
  assert.deepEqual(run('unique', [3, 1, 2, 2, 1]), [[1, 2, 3]]);
  assert.deepEqual(run('unique', []), [[]]);
  assert.deepEqual(run('unique', [null, 1, null]), [[null, 1]]);
  assert.deepEqual(run('unique', [[2], [1], [2]]), [[[1], [2]]]);
  assert.deepEqual(run('unique', [{ b: 1 }, { a: 1 }, { b: 1 }]), [[{ a: 1 }, { b: 1 }]]);
  assert.deepEqual(run('unique_by(.)', [3, 1, 2, 2, 1]), [[1, 2, 3]]);
  assert.deepEqual(run('unique_by(.a)', [{ a: 2 }, { a: 1 }, { a: 2 }]), [[{ a: 1 }, { a: 2 }]]);
  assert.deepEqual(run('unique_by(.)', []), [[]]);
});

test('unique errors on a non-array (jq-1.8.2 f_unique)', () => {
  fails('unique', 1, 'number (1) cannot be sorted, as it is not an array');
  fails('unique', 'a', 'string ("a") cannot be sorted, as it is not an array');
  fails('unique', { a: 1 }, 'object ({"a":1}) cannot be sorted, as it is not an array');
  fails('unique', null, 'null (null) cannot be sorted, as it is not an array');
});

test('unique_by errors, from the keys first', () => {
  fails('unique_by(.)', 1, 'Cannot iterate over number (1)');
  fails('unique_by(.)', 'a', 'Cannot iterate over string ("a")');
  fails('unique_by(.)', null, 'Cannot iterate over null (null)');
  fails('unique_by(.)', { a: 1, b: 2 }, 'object ({"a":1,"b":2}) and array ([[1],[2]]) cannot be sorted, as they are not both arrays');
});
