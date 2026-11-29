// L46-indices: indices(i) on strings (code point offsets, overlapping) and arrays (element and sub-array
// positions), and jv_get's answer on every other input.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('strings: overlapping matches at code point offsets', () => {
  assert.deepEqual(run('indices("bc")', 'abcabc'), [[1, 4]]);
  assert.deepEqual(run('indices("aa")', 'aaa'), [[0, 1]]);
  assert.deepEqual(run('indices("aba")', 'ababa'), [[0, 2]]);
  assert.deepEqual(run('indices("d")', 'abc'), [[]]);
  assert.deepEqual(run('indices("abcd")', 'abc'), [[]]);
  assert.deepEqual(run('indices("o")', 'foobar'), [[1, 2]]);
  assert.deepEqual(run('indices("o")', '🇬🇧oo'), [[2, 3]]);
  assert.deepEqual(run('indices("o")', 'ƒoo'), [[1, 2]]);
  assert.deepEqual(run('indices("😀")', 'a😀b😀'), [[1, 3]]);
  assert.deepEqual(run('indices("!")', 'здравствуй мир!'), [[14]]);
});

test('strings: the empty needle matches nowhere', () => {
  assert.deepEqual(run('indices("")', 'abc'), [[]]);
  assert.deepEqual(run('indices("")', ''), [[]]);
});

test('arrays: element positions under jq equality', () => {
  assert.deepEqual(run('indices(1)', [0, 1, 1, 2, 3, 4, 1, 5]), [[1, 2, 6]]);
  assert.deepEqual(run('indices(2)', [1, 2, 3, 2]), [[1, 3]]);
  assert.deepEqual(run('indices(4)', [1, 2, 3]), [[]]);
  assert.deepEqual(run('indices(null)', [null, 1, null]), [[0, 2]]);
  assert.deepEqual(run('indices(true)', [true, false, true]), [[0, 2]]);
  assert.deepEqual(run('indices({"b":2,"a":1})', [{ a: 1, b: 2 }]), [[0]]);
  assert.deepEqual(run('indices(0)', [0, -0]), [[0, 1]]);
  assert.deepEqual(run('indices("a")', ['a', 'b', 'a']), [[0, 2]]);
  assert.deepEqual(run('indices("a")', [1, 2]), [[]]);
});

test('arrays: sub-array positions, overlapping', () => {
  assert.deepEqual(run('indices([1,2])', [0, 1, 2, 3, 1, 4, 2, 5, 1, 2, 6, 7]), [[1, 8]]);
  assert.deepEqual(run('indices([1,1])', [1, 1, 1]), [[0, 1]]);
  assert.deepEqual(run('indices([1,2,1])', [1, 2, 1, 2, 1]), [[0, 2]]);
  assert.deepEqual(run('indices([2,3])', [1, [2, 3], [2, 3]]), [[]]);
  assert.deepEqual(run('indices([[]])', [[]]), [[0]]);
  assert.deepEqual(run('indices([])', [1, 2]), [[]]);
  assert.deepEqual(run('indices([1,2])', [1]), [[]]);
});

test('one call per output of the argument', () => {
  assert.deepEqual(run('indices("b","c")', 'abc'), [[1], [2]]);
  assert.deepEqual(run('indices(1,2)', [3, 1, 2]), [[1], [2]]);
});

test('objects, null and the other types go through jv_get', () => {
  assert.deepEqual(run('indices("a")', { a: 1 }), [1]);
  assert.deepEqual(run('indices("b")', { a: 1 }), [null]);
  assert.deepEqual(run('indices("a")', { a: [1, 2] }), [[1, 2]]);
  assert.deepEqual(run('indices("a")', null), [null]);
  assert.deepEqual(run('indices(1)', null), [null]);
  assert.deepEqual(run('indices({"a":1})', null), [null]);
  fails('indices("a")', 1, 'Cannot index number with string ("a")');
  fails('indices(false)', false, 'Cannot index boolean with boolean (false)');
  fails('indices(1)', 'abc', 'Cannot index string with number (1)');
  fails('indices(null)', 'abc', 'Cannot index string with null (null)');
  fails('indices(1)', { a: 1 }, 'Cannot index object with number (1)');
  fails('indices([1])', { a: 1 }, 'Cannot index object with array ([1])');
  fails('indices(null)', { a: 1 }, 'Cannot index object with null (null)');
  fails('indices({"a":1})', { a: 1 }, 'Cannot index object with object ({"a":1})');
  fails('indices([1])', null, 'Cannot index null with array ([1])');
  fails('indices(null)', null, 'Cannot index null with null (null)');
});
