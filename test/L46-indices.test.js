// L46-indices: indices(x), code point offsets on strings, positions on arrays. The public examples
// (examples/L46-indices.json) are run by tools/run.mjs; these tests cover the edges the examples do not: empty
// needles, overlapping matches, multibyte code points, array subsequences, the object and null fallbacks, and
// the error messages (probed on jq 1.8.2's jv_get: "Cannot index <type> with <type> (<key>)").

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('strings: every code point offset of the needle, overlapping matches included', () => {
  assert.deepEqual(run('indices("bc")', 'abcabc'), [[1, 4]]);
  assert.deepEqual(run('indices("aa")', 'aaa'), [[0, 1]]);
  assert.deepEqual(run('indices("aba")', 'xababababax'), [[1, 3, 5, 7]]);
  assert.deepEqual(run('indices("l")', 'hello'), [[2, 3]]);
  assert.deepEqual(run('indices("z")', 'abc'), [[]]);
  assert.deepEqual(run('indices("abcd")', 'abc'), [[]]);
  assert.deepEqual(run('indices("o")', '🇬🇧oo'), [[2, 3]]);
  assert.deepEqual(run('indices("o")', 'ƒoo'), [[1, 2]]);
  assert.deepEqual(run('indices("😀")', '😀x😀'), [[0, 2]]);
  assert.deepEqual(run('indices("é")', 'aébé'), [[1, 3]]);
  assert.deepEqual(run('indices("!")', 'здравствуй мир!'), [[14]]);
});

test('strings: an empty needle matches nowhere', () => {
  assert.deepEqual(run('indices("")', 'abc'), [[]]);
  assert.deepEqual(run('indices("")', ''), [[]]);
});

test('arrays: positions of an element, by jq equality', () => {
  assert.deepEqual(run('indices(1)', [0, 1, 1, 2, 3, 4, 1, 5]), [[1, 2, 6]]);
  assert.deepEqual(run('indices(1)', [1.0, 1]), [[0, 1]]);
  assert.deepEqual(run('indices(null)', [null, 1]), [[0]]);
  assert.deepEqual(run('indices(false)', [true, false]), [[1]]);
  assert.deepEqual(run('indices("1")', [1, 2]), [[]]);
  assert.deepEqual(run('indices(3)', [1, 2]), [[]]);
  assert.deepEqual(run('indices(1)', []), [[]]);
  assert.deepEqual(run('indices({"a": 1})', [{ a: 1 }]), [[0]]);
  assert.deepEqual(run('indices({"a": 1})', [1, 2]), [[]]);
});

test('arrays: an array argument searches for the subsequence, overlapping included', () => {
  assert.deepEqual(run('indices([1, 2])', [0, 1, 2, 3, 1, 4, 2, 5, 1, 2, 6, 7]), [[1, 8]]);
  assert.deepEqual(run('indices([1, 1])', [1, 1, 1]), [[0, 1]]);
  assert.deepEqual(run('indices([1, 2])', [1]), [[]]);
  assert.deepEqual(run('indices([])', [1, 2]), [[]]);
  assert.deepEqual(run('indices([2])', [1, 2, 3]), [[1]]);
  assert.deepEqual(run('indices([1])', [[1], [2], [1]]), [[]]);
});

test('objects and null: the input indexed by the argument', () => {
  assert.deepEqual(run('indices("a")', { a: 1 }), [1]);
  assert.deepEqual(run('indices("b")', { a: 1 }), [null]);
  assert.deepEqual(run('indices("a")', {}), [null]);
  assert.deepEqual(run('indices("a")', { a: { b: 2 } }), [{ b: 2 }]);
  assert.deepEqual(run('indices(1)', null), [null]);
  assert.deepEqual(run('indices("a")', null), [null]);
});

test('errors: anything else raises what indexing it raises', () => {
  fails('indices(1)', 1, 'Cannot index number with number (1)');
  fails('indices(1.5)', 1.5, 'Cannot index number with number (1.5)');
  fails('indices(true)', true, 'Cannot index boolean with boolean (true)');
  fails('indices(1)', 'abc', 'Cannot index string with number (1)');
  fails('indices(null)', 'abc', 'Cannot index string with null (null)');
  fails('indices([1])', 'abc', 'Cannot index string with array ([1])');
  fails('indices(1)', { a: 1 }, 'Cannot index object with number (1)');
  fails('indices(null)', null, 'Cannot index null with null (null)');
});

test('one output per output of the argument', () => {
  assert.deepEqual(run('indices(1, 2)', [1, 2, 1]), [[0, 2], [1]]);
  assert.deepEqual(run('indices("a", "b")', 'abc'), [[0], [1]]);
});
