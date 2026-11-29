// L44-contains: contains(b), substring on strings and recursive on arrays and objects.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';
import { containsValue } from '../src/builtins/contains.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('contains: a string holds a string as a substring', () => {
  assert.deepEqual(run('[("foo" | contains("foo")), ("foobar" | contains("foo")), ("foo" | contains("foobar"))]', {}), [[true, true, false]]);
  assert.deepEqual(run('contains("")', 'abc'), [true]);
  assert.deepEqual(run('contains("aa")', 'aaa'), [true]);
  assert.deepEqual(run('contains("b")', 'ab'), [true]);
  assert.deepEqual(run('contains("b")', 'a'), [false]);
  assert.deepEqual(run('contains("🇬")', '🇬🇧oo'), [true]);
  assert.deepEqual(run('[contains(""), contains("a"), contains("ab"), contains("c"), contains("d")]', 'ab\u0000cd'), [[true, true, true, true, true]]);
  assert.deepEqual(run('[contains("@"), contains("\\u0000@"), contains("\\u0000what")]', 'ab\u0000cd'), [[false, false, false]]);
});

test('contains: an array holds an array where every needle element is held by some element', () => {
  assert.deepEqual(run('contains([1, 2])', [1, 2, 3]), [true]);
  assert.deepEqual(run('contains([3, 1])', [1, 2, 3]), [true]);
  assert.deepEqual(run('contains([1, 4])', [1, 2, 3]), [false]);
  assert.deepEqual(run('contains([4])', [1, 2, 3]), [false]);
  assert.deepEqual(run('contains([])', [1, 2]), [true]);
  assert.deepEqual(run('contains([1])', []), [false]);
  assert.deepEqual(run('contains([[2]])', [[1, 2], [3]]), [true]);
  assert.deepEqual(run('contains([[4]])', [[1, 2], [3]]), [false]);
  assert.deepEqual(run('contains([2, 3])', [[1, 2], [3]]), [false]);
  assert.deepEqual(run('contains(["baz", "bar"])', ['foobar', 'foobaz']), [true]);
  assert.deepEqual(run('contains(["blap"])', ['foobar', 'foobaz']), [false]);
});

test('contains: an object holds an object where every needle key is present with a held value', () => {
  assert.deepEqual(run('contains({"a":1})', { a: 1 }), [true]);
  assert.deepEqual(run('contains({"a":2})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"b":1})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({})', { a: 1 }), [true]);
  assert.deepEqual(run('contains({"a":1})', {}), [false]);
  assert.deepEqual(run('contains({"a":{"b":1}})', { a: { b: 1 } }), [true]);
  assert.deepEqual(run('contains({"a":{"b":2}})', { a: { b: 1 } }), [false]);
  assert.deepEqual(run('contains({"a":[2]})', { a: [1, 2] }), [true]);
  assert.deepEqual(run('contains({"a":[3]})', { a: [1, 2] }), [false]);
  assert.deepEqual(run('contains({"a":null})', { a: null }), [true]);
  assert.deepEqual(run('contains({"a":1})', { a: null }), [false]);
});

test('contains: anything else holds where it is equal, except two unequal numbers', () => {
  assert.deepEqual(run('contains(1)', 1), [true]);
  assert.deepEqual(run('contains(2)', 1), [false]);
  assert.deepEqual(run('contains(1.5)', 1.5), [true]);
  assert.deepEqual(run('contains(null)', null), [true]);
  assert.deepEqual(run('contains(true)', true), [true]);
  assert.deepEqual(run('contains([-0])', [0, -0]), [true]);
});

test('contains: a pair of other kinds cannot have its containment checked', () => {
  fails('contains("1")', 1, 'number (1) and string ("1") cannot have their containment checked');
  fails('contains(false)', true, 'boolean (true) and boolean (false) cannot have their containment checked');
  fails('contains(1)', 'a', 'string ("a") and number (1) cannot have their containment checked');
  fails('contains(1)', [1], 'array ([1]) and number (1) cannot have their containment checked');
  fails('contains(1)', { a: 1 }, 'object ({"a":1}) and number (1) cannot have their containment checked');
  fails('contains([1])', 'abc', 'string ("abc") and array ([1]) cannot have their containment checked');
  fails('contains(1)', null, 'null (null) and number (1) cannot have their containment checked');
});

test('contains: a mismatch inside the recursion counts as not contained, not an error', () => {
  assert.deepEqual(run('contains([["a"]])', [[1]]), [false]);
  assert.deepEqual(run('contains({"a":"x"})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"a":[1]})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"a":"x"})', { a: [1] }), [false]);
  assert.deepEqual(run('contains([1,"a"])', [1, 2]), [false]);
});

test('contains: one call per output of the argument', () => {
  assert.deepEqual(run('contains(1,2)', 1), [true, false]);
  assert.deepEqual(run('contains([1],[2])', [1, 2, 3]), [true, true]);
});

test('contains: the depth limit, checked on the leaf itself (inputs through jq() cannot be this deep)', () => {
  const deep = (n) => { let v = []; for (let i = 0; i < n; i += 1) v = [v]; return v; };
  assert.equal(containsValue(deep(10000), deep(10000)), true);
  assert.equal(containsValue(deep(10002), [[]]), true);
  assert.throws(() => containsValue(deep(10001), deep(10001)), (e) => e.name === 'JqError' && e.value === 'Containment check too deep');
  assert.throws(() => containsValue(deep(10002), deep(10002)), (e) => e.name === 'JqError' && e.value === 'Containment check too deep');
});
