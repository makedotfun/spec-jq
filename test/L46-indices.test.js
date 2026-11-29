// L46-indices: indices(i) — positions on arrays, code point offsets on strings, the plain index otherwise.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { indices } from '../src/builtins/indices.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('arrays: elements and subarrays', () => {
  assert.deepEqual(run('indices(1)', [0, 1, 1, 2, 3, 4, 1, 5]), [[1, 2, 6]]);
  assert.deepEqual(run('indices("a")', [1, 2]), [[]]);
  assert.deepEqual(indices([1, 1, 1], [1, 1]), [0, 1]);
  assert.deepEqual(indices([0, 1, 2, 3, 1, 4, 2, 5, 1, 2, 6, 7], [1, 2]), [1, 8]);
  assert.deepEqual(indices([1], [1, 2]), []);
  assert.deepEqual(indices([[1], [1]], [1]), []);
  assert.deepEqual(indices([1, [1]], [1]), [0]);
  assert.deepEqual(indices([{ a: 1 }], [{ a: 1 }]), [0]);
  assert.deepEqual(indices([1, 2], []), []);
  assert.deepEqual(indices([], []), []);
  assert.deepEqual(indices([null, 1], null), [0]);
  assert.deepEqual(indices([1, 2], null), []);
  assert.deepEqual(indices([1], [1, null]), []);
});

test('strings: code point offsets, overlaps, the empty needle', () => {
  assert.deepEqual(run('indices(", ")', 'a,b, cd,e, fgh, ijkl'), [[3, 9, 14]]);
  assert.deepEqual(run('indices("o")', '🇬🇧oo'), [[2, 3]]);
  assert.deepEqual(run('indices("o")', 'ƒoo'), [[1, 2]]);
  assert.deepEqual(run('indices("aa")', 'aaa'), [[0, 1]]);
  assert.deepEqual(run('indices("")', 'abc'), [[]]);
  assert.deepEqual(run('indices("")', ''), [[]]);
  assert.deepEqual(run('indices("abcd")', 'abc'), [[]]);
});

test('anything else: the plain index of the input by the needle', () => {
  assert.deepEqual(run('indices("a")', { a: 1 }), [1]);
  assert.deepEqual(run('indices("b")', { a: 1 }), [null]);
  assert.deepEqual(run('indices(1)', null), [null]);
  assert.equal(indices('abc', { start: 0, end: 2 }), 'ab');
  fails('indices(1)', 'abc', 'Cannot index string with number (1)');
  assert.throws(() => indices('abc', ['a']), (e) => e.name === 'JqError' && e.value === 'Cannot index string with array (["a"])');
  fails('indices(null)', 'abc', 'Cannot index string with null (null)');
  fails('indices(1)', 123, 'Cannot index number with number (1)');
  fails('indices(true)', true, 'Cannot index boolean with boolean (true)');
  fails('indices(0)', { a: 1 }, 'Cannot index object with number (0)');
  assert.throws(() => indices(null, [1]), (e) => e.name === 'JqError' && e.value === 'Cannot index null with array ([1])');
});
