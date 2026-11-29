// L43-min-max: min, max, min_by(f) and max_by(f).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('min and max of an array, null of an empty one', () => {
  assert.deepEqual(run('min', [3, 1, 2]), [1]);
  assert.deepEqual(run('max', [3, 1, 2]), [3]);
  assert.deepEqual(run('min', []), [null]);
  assert.deepEqual(run('max', []), [null]);
  assert.deepEqual(run('min', [null, 1]), [null]);
  assert.deepEqual(run('max', [null, 1]), [1]);
  assert.deepEqual(run('min', [false, true, null]), [null]);
  assert.deepEqual(run('min', [{ a: 1 }]), [{ a: 1 }]);
  assert.deepEqual(run('min', [[2], [1]]), [[[1]]]);
  assert.deepEqual(run('max', [[2], [1]]), [[[2]]]);
  assert.deepEqual(run('min', [2, 1, 1, 2]), [1]);
  assert.deepEqual(run('max', [2, 1, 1, 2]), [2]);
  assert.deepEqual(run('min', [3, Number.NaN, 1]), [Number.NaN]);
});

test('min_by and max_by by key; ties keep the first for min, the last for max', () => {
  assert.deepEqual(run('min_by(.)', [3, 1, 2]), [1]);
  assert.deepEqual(run('max_by(.)', [3, 1, 2]), [3]);
  assert.deepEqual(run('min_by(.)', []), [null]);
  assert.deepEqual(run('max_by(.)', []), [null]);
  assert.deepEqual(run('min_by(.a)', [{ a: 2 }, { a: 1 }]), [{ a: 1 }]);
  assert.deepEqual(run('max_by(.a)', [{ a: 2 }, { a: 1 }]), [{ a: 2 }]);
  assert.deepEqual(run('min_by(.a)', [{ a: 1, v: 'x' }, { a: 1, v: 'y' }]), [{ a: 1, v: 'x' }]);
  assert.deepEqual(run('max_by(.a)', [{ a: 1, v: 'x' }, { a: 1, v: 'y' }]), [{ a: 1, v: 'y' }]);
  assert.deepEqual(run('min_by(if . == 1 then 0, 10 else . end)', [3, 1, 2]), [1]);
  assert.deepEqual(run('min_by(if . == 1 then 0 else empty end)', [3, 1, 2]), [3]);
  assert.deepEqual(run('max_by(if . == 1 then 0 else empty end)', [3, 1, 2]), [1]);
  assert.deepEqual(run('min_by(empty)', [3, 1, 2]), [3]);
  assert.deepEqual(run('max_by(empty)', [3, 1, 2]), [2]);
  assert.deepEqual(run('min_by(.)', [null, null, 1]), [null]);
});

test('min and max error on a non-array', () => {
  fails('min', 1, 'number (1) and number (1) cannot be iterated over');
  fails('min', 'a', 'string ("a") and string ("a") cannot be iterated over');
  fails('min', { a: 1 }, 'object ({"a":1}) and object ({"a":1}) cannot be iterated over');
  fails('min', null, 'null (null) and null (null) cannot be iterated over');
  fails('max', 1, 'number (1) and number (1) cannot be iterated over');
  fails('max', { a: 1, b: 2 }, 'object ({"a":1,"b":2}) and object ({"a":1,"b":2}) cannot be iterated over');
});

test('min_by and max_by error, from the keys first', () => {
  fails('min_by(.)', 1, 'Cannot iterate over number (1)');
  fails('min_by(.)', 'a', 'Cannot iterate over string ("a")');
  fails('min_by(.)', null, 'Cannot iterate over null (null)');
  fails('max_by(.)', 1, 'Cannot iterate over number (1)');
  fails('min_by(.)', { a: 1, b: 2 }, 'object ({"a":1,"b":2}) and array ([[1],[2]]) cannot be iterated over');
  fails('max_by(.)', { a: 1 }, 'object ({"a":1}) and array ([[1]]) cannot be iterated over');
});
