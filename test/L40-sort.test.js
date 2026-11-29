// L40-sort: sort and sort_by(f), stable, by every output of f.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('sort orders by jq total order', () => {
  assert.deepEqual(run('sort', [3, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('sort', []), [[]]);
  assert.deepEqual(run('sort', [1]), [[1]]);
  assert.deepEqual(run('sort', [true, null, 'a', 2, [1], { a: 1 }, false]), [[null, false, true, 2, 'a', [1], { a: 1 }]]);
  assert.deepEqual(run('sort', [[2, 1], [1, 2], [1, 1]]), [[[1, 1], [1, 2], [2, 1]]]);
  assert.deepEqual(run('sort', [{ b: 1 }, { a: 1 }]), [[{ a: 1 }, { b: 1 }]]);
  assert.deepEqual(run('sort', [3, Number.NaN, 1]), [[Number.NaN, 1, 3]]);
});

test('sort_by sorts by every output of f, stably', () => {
  assert.deepEqual(run('sort_by(.)', [3, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('sort_by(.a)', [{ a: 2 }, { a: 1 }]), [[{ a: 1 }, { a: 2 }]]);
  assert.deepEqual(run('sort_by(.a)', [{ a: 1, v: 'a' }, { a: 1, v: 'b' }, { a: 0, v: 'c' }]), [[{ a: 0, v: 'c' }, { a: 1, v: 'a' }, { a: 1, v: 'b' }]]);
  assert.deepEqual(run('sort_by(if . == 1 then 0, 1 else . end)', [3, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('sort_by(. as $x | if $x == 1 then 0, 10 else $x end)', [3, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('sort_by(empty)', [3, 1, 2]), [[3, 1, 2]]);
  assert.deepEqual(run('sort_by(.)', []), [[]]);
  assert.deepEqual(run('sort_by(.[0])', [[2], [1, 1], [1]]), [[[1, 1], [1], [2]]]);
});

test('sort errors on a non-array', () => {
  fails('sort', 1, 'number (1) cannot be sorted, as it is not an array');
  fails('sort', 'a', 'string ("a") cannot be sorted, as it is not an array');
  fails('sort', { a: 1 }, 'object ({"a":1}) cannot be sorted, as it is not an array');
  fails('sort', null, 'null (null) cannot be sorted, as it is not an array');
  fails('sort', true, 'boolean (true) cannot be sorted, as it is not an array');
});

test('sort_by errors, from the keys first', () => {
  fails('sort_by(.)', 1, 'Cannot iterate over number (1)');
  fails('sort_by(.)', 'a', 'Cannot iterate over string ("a")');
  fails('sort_by(.)', null, 'Cannot iterate over null (null)');
  fails('sort_by(.)', true, 'Cannot iterate over boolean (true)');
  fails('sort_by(.)', { a: 1 }, 'object ({"a":1}) and array ([[1]]) cannot be sorted, as they are not both arrays');
  fails('sort_by(.)', { a: 1, b: 2 }, 'object ({"a":1,"b":2}) and array ([[1],[2]]) cannot be sorted, as they are not both arrays');
  fails('sort_by(.)', { b: 2, a: 1 }, 'object ({"b":2,"a":1}) and array ([[2],[1]]) cannot be sorted, as they are not both arrays');
  fails('sort_by(.)', { x: [1, 2] }, 'object ({"x":[1,2]}) and array ([[[1,2]]]) cannot be sorted, as they are not both arrays');
  fails('sort_by(.a)', { a: 1 }, 'Cannot index number with string ("a")');
});
