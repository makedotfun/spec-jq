// L41-group-by: group_by(f).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('group_by groups by key, groups in sorted key order', () => {
  assert.deepEqual(run('group_by(.)', [1, 2, 3]), [[[1], [2], [3]]]);
  assert.deepEqual(run('group_by(.)', [3, 1, 2, 1]), [[[1, 1], [2], [3]]]);
  assert.deepEqual(run('group_by(.a)', [{ a: 1 }, { a: 2 }, { a: 1 }]), [[[{ a: 1 }, { a: 1 }], [{ a: 2 }]]]);
  assert.deepEqual(run('group_by(.)', []), [[]]);
  assert.deepEqual(run('group_by(.)', [null, 1, null]), [[[null, null], [1]]]);
  assert.deepEqual(run('group_by(.k)', [{ k: 1, v: 'a' }, { k: 1, v: 'b' }]), [[[{ k: 1, v: 'a' }, { k: 1, v: 'b' }]]]);
  assert.deepEqual(run('group_by(if . == 1 then 0, 1 else . end)', [3, 1, 2]), [[[1], [2], [3]]]);
  assert.deepEqual(run('group_by(empty)', [3, 1, 2]), [[[3, 1, 2]]]);
});

test('group_by errors, from the keys first', () => {
  fails('group_by(.)', 1, 'Cannot iterate over number (1)');
  fails('group_by(.)', 'a', 'Cannot iterate over string ("a")');
  fails('group_by(.)', null, 'Cannot iterate over null (null)');
  fails('group_by(.)', { a: 1, b: 2 }, 'object ({"a":1,"b":2}) and array ([[1],[2]]) cannot be sorted, as they are not both arrays');
});
