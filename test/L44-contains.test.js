// L44-contains: contains(b) as jq-1.8.2's f_contains over jvp_contains — substring on strings, recursive on
// arrays and objects, equality on the other kinds; the wrapper refuses mismatched kinds (and unequal
// booleans) before the recursion starts, and the recursion has jq's depth limit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('contains on strings is a substring test', () => {
  assert.deepEqual(run('contains("foo")', 'foobar'), [true]);
  assert.deepEqual(run('contains("baz")', 'foobar'), [false]);
  assert.deepEqual(run('contains("")', 'foo'), [true]);
  assert.deepEqual(run('contains("foo")', ''), [false]);
  assert.deepEqual(run('contains("😀")', 'a😀b'), [true]);
  assert.deepEqual(run('contains("ab\\u0000c")', 'ab' + String.fromCharCode(0) + 'cd'), [true]);
});

test('contains on numbers and null is equality', () => {
  assert.deepEqual(run('contains(1)', 1), [true]);
  assert.deepEqual(run('contains(2)', 1), [false]);
  assert.deepEqual(run('contains(1.0)', 1), [true]);
  assert.deepEqual(run('contains(0)', -0), [true]);
  assert.deepEqual(run('contains(null)', null), [true]);
});

test('contains on arrays: each needle element in some haystack element', () => {
  // The same haystack element may serve twice.
  assert.deepEqual(run('contains([1, 1])', [1]), [true]);
  assert.deepEqual(run('contains([1])', [1, 1]), [true]);
  assert.deepEqual(run('contains([2, 1])', [1, 2]), [true]);
  // Containment, not equality, element by element.
  assert.deepEqual(run('contains([[1, 2]])', [[1, 2, 3]]), [true]);
  assert.deepEqual(run('contains([])', [1]), [true]);
  // A kind mismatch inside just fails that element; nothing raises.
  assert.deepEqual(run('contains(["a"])', [1]), [false]);
  assert.deepEqual(run('contains([false])', [true]), [false]);
});

test('contains on objects: each needle key present with a contained value', () => {
  assert.deepEqual(run('contains({"a": 1})', { a: 1, b: 2 }), [true]);
  assert.deepEqual(run('contains({"a": 2})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"b": 1})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"b": null})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({"a": {"b": 1}})', { a: { b: 1, c: 2 } }), [true]);
  assert.deepEqual(run('contains({"a": "x"})', { a: 1 }), [false]);
  assert.deepEqual(run('contains({})', { a: 1 }), [true]);
});

test('the wrapper refuses pairs whose containment cannot be checked', () => {
  fails('contains(1)', 'foo', 'string ("foo") and number (1) cannot have their containment checked');
  fails('contains("a")', 1, 'number (1) and string ("a") cannot have their containment checked');
  fails('contains(1)', null, 'null (null) and number (1) cannot have their containment checked');
  fails('contains(null)', 1, 'number (1) and null (null) cannot have their containment checked');
  fails('contains([])', {}, 'object ({}) and array ([]) cannot have their containment checked');
  fails('contains({})', [], 'array ([]) and object ({}) cannot have their containment checked');
  // Two booleans are refused unless they are equal — jq 1.8.2 as released, not its tag's source.
  fails('contains(false)', true, 'boolean (true) and boolean (false) cannot have their containment checked');
  fails('contains(true)', false, 'boolean (false) and boolean (true) cannot have their containment checked');
  assert.deepEqual(run('contains(true)', true), [true]);
  assert.deepEqual(run('contains(false)', false), [true]);
});

test('contains recurses into deep structures', () => {
  // The 10000-deep boundary itself is examples L44-contains.ex9/ex10, run through tools/run.mjs's worker;
  // this is the same shape far inside the limit, in this process.
  let deep = [];
  for (let i = 0; i < 200; i++) deep = [deep];
  assert.deepEqual(run('contains(.)', deep), [true]);
  assert.deepEqual(run('contains([[]])', deep), [true]);
});
