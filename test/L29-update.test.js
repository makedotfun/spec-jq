// L29-update: update-assignment `a |= f` — the first output of f replaces, an empty update deletes —
// and map_values(f). The left side runs in path mode; replacements land as they are read, deletions
// are held back and taken together at the end.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const plain = (v) => JSON.parse(JSON.stringify(v));
const run = (filter, input) => plain([...jq(filter, input)]);
const fails = (filter, input, value) =>
  assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('replaces the value at each path with the first output of the right side', () => {
  assert.deepEqual(run('.foo |= .+1', { foo: 42 }), [{ foo: 43 }]);
  assert.deepEqual(run('.a |= (1, 2)', { a: 0 }), [{ a: 1 }]);
  assert.deepEqual(run('.a |= (1, error("x"))', { a: 0 }), [{ a: 1 }]);
  assert.deepEqual(run('.a |= .', { b: 1 }), [{ b: 1, a: null }]);
  assert.deepEqual(run('.[0].a |= {"old":., "new":(.+1)}', [{ a: 1, b: 2 }]), [[{ a: { old: 1, new: 2 }, b: 2 }]]);
  assert.deepEqual(run('def inc(x): x |= .+1; inc(.[].a)', [{ a: 1 }, { a: 2 }]), [[{ a: 2 }, { a: 3 }]]);
  assert.deepEqual(run('.a? |= 5', 5), [5]);
  assert.deepEqual(run('.a? |= 5', { a: 1 }), [{ a: 5 }]);
});

test('creates the structure a missing path needs, as setpath does', () => {
  assert.deepEqual(run('.a.b |= 5', null), [{ a: { b: 5 } }]);
  assert.deepEqual(run('.a[0] |= 5', null), [{ a: [5] }]);
  assert.deepEqual(run('.[5] |= 9', [0]), [[0, null, null, null, null, 9]]);
  assert.deepEqual(run('.b |= 5', { a: 1 }), [{ a: 1, b: 5 }]);
});

test('an empty update deletes, and the deletions are simultaneous', () => {
  assert.deepEqual(run('.a |= empty', { a: 0, b: 1 }), [{ b: 1 }]);
  assert.deepEqual(run('. |= empty', { a: 1 }), [null]);
  assert.deepEqual(run('.foo[1,4,2,3] |= empty', { foo: [0, 1, 2, 3, 4, 5] }), [{ foo: [0, 5] }]);
  assert.deepEqual(run('(.[2], .[0]) |= empty', [0, 1, 2]), [[1]]);
  assert.deepEqual(run('.[] |= select(. % 2 == 0)', [0, 1, 2, 3, 4, 5]), [[0, 2, 4]]);
  assert.deepEqual(run('.b |= empty', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('.[5] |= empty', [1, 2]), [[1, 2]]);
});

test('replacements are read back as they land; deletions wait until the end', () => {
  assert.deepEqual(run('(.[0], .[0]) |= .+1', [5]), [[7]]);
  assert.deepEqual(run('(.[0], .[1]) |= (if . == 0 then empty else .+10 end)', [0, 1, 2]), [[11, 2]]);
  assert.deepEqual(run('(.[0], .[0]) |= (if . == 0 then .+10 else empty end)', [0, 1, 2]), [[1, 2]]);
  assert.deepEqual(run('(.a, .a.b) |= (if type == "object" then {"b":10} else .+1 end)', { a: { b: 1 } }), [{ a: { b: 11 } }]);
  assert.deepEqual(run('(.a, .a.b) |= (if type == "object" then empty else .+1 end)', { a: { b: 1 } }), [{}]);
});

test('a slice update splices, and an empty one cuts the slice out', () => {
  assert.deepEqual(run('.[1:3] |= [9,9,9]', [0, 1, 2, 3, 4]), [[0, 9, 9, 9, 3, 4]]);
  assert.deepEqual(run('.[1:3] |= .+[8]', [0, 1, 2, 3, 4]), [[0, 1, 2, 8, 3, 4]]);
  assert.deepEqual(run('.[1:3] |= empty', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  fails('.[1:3] |= 5', [0, 1, 2, 3], 'A slice of an array can only be assigned another array');
  fails('.a[1:2] |= [9]', { a: 'hello' }, 'Cannot update string slices');
  fails('.a[1:2] |= empty', { a: 'hello' }, 'Cannot delete fields from string');
});

test('errors are jq\'s own, from whichever step raises them', () => {
  fails('(1) |= 5', null, 'Invalid path expression with result 1');
  fails('(.[0] + 0) |= 9', [5], 'Invalid path expression with result 5');
  fails('.a |= error("x")', { a: 1 }, 'x');
  fails('.a |= 5', [1, 2], 'Cannot index array with string ("a")');
  fails('.[0] |= 5', { a: 1 }, 'Cannot index object with number (0)');
  fails('.[] |= .+1', 5, 'Cannot iterate over number (5)');
  fails('.a |= .+1', { a: { b: 1 } }, 'object ({"b":1}) and number (1) cannot be added');
});

test('map_values is `.[] |= f` over arrays and objects alike', () => {
  assert.deepEqual(run('map_values(.+1)', [0, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('map_values(.+1)', { a: 1, b: 2 }), [{ a: 2, b: 3 }]);
  assert.deepEqual(run('map_values(empty)', { a: 1, b: 2 }), [{}]);
  assert.deepEqual(run('map_values((., .))', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('map_values(map_values(.+1))', [[1], [2]]), [[[2], [3]]]);
  fails('map_values(.+1)', 1, 'Cannot iterate over number (1)');
  fails('map_values(.+1)', null, 'Cannot iterate over null (null)');
});

test('the input is never mutated', () => {
  const input = { a: { b: 1 }, list: [1, 2, 3] };
  const snapshot = JSON.stringify(input);
  run('.a |= {"c":2}', input);
  run('.list[0] |= empty', input);
  run('.list |= map_values(.+1)', input);
  assert.equal(JSON.stringify(input), snapshot);
});
