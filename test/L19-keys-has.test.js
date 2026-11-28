// L19-keys-has: keys, keys_unsorted, has(k) and in(xs), and jq's messages for the shapes they refuse.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { builtinOf } from '../src/core/registry.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('keys sorts, keys_unsorted keeps order', () => {
  assert.deepEqual(run('keys', { b: 1, a: 2 }), [['a', 'b']]);
  assert.deepEqual(run('keys', [3, 2, 1]), [[0, 1, 2]]);
  assert.deepEqual(run('keys', {}), [[]]);
  assert.deepEqual(run('keys', []), [[]]);
  assert.deepEqual(run('keys', { 10: 1, 2: 2, 1: 3 }), [['1', '10', '2']]);
  assert.deepEqual(run('keys', { 'é': 1, z: 2, '😀': 3 }), [['z', 'é', '😀']]);
  assert.deepEqual(run('keys', { '￿': 1, '😀': 2 }), [['￿', '😀']]);
  assert.deepEqual(run('keys_unsorted', { b: 1, a: 2 }), [['b', 'a']]);
  assert.deepEqual(run('keys_unsorted', [3, 2, 1]), [[0, 1, 2]]);
});

test('keys refuses what has no keys', () => {
  fails('keys', 1, 'number (1) has no keys');
  fails('keys', null, 'null (null) has no keys');
  fails('keys', 's', 'string ("s") has no keys');
  fails('keys', true, 'boolean (true) has no keys');
  fails('keys_unsorted', 1.5, 'number (1.5) has no keys');
  fails('keys', 'abcdefghijklmnopqrstuvwxyz0123456789', 'string ("abcdefghijklmnopqrstuvwx...") has no keys');
});

test('has answers objects, arrays and null', () => {
  assert.deepEqual(run('has("a")', { a: 1 }), [true]);
  assert.deepEqual(run('has("b")', { a: 1 }), [false]);
  assert.deepEqual(run('has("")', {}), [false]);
  assert.deepEqual(run('has(0)', [1, 2]), [true]);
  assert.deepEqual(run('has(1)', [1, 2]), [true]);
  assert.deepEqual(run('has(2)', [1, 2]), [false]);
  // A negative literal in a filter is L09-additive's syntax, not landed yet: drive the builtin directly.
  const hasFn = builtinOf('has', 1).fn;
  assert.equal(hasFn([1, 2], -1), false);
  assert.equal(hasFn([1, 2], -0.5), true);
  assert.equal(hasFn([1, 2], -1.5), false);
  assert.deepEqual(run('has(1.5)', [1, 2]), [true]);
  assert.deepEqual(run('has(1.9)', [1, 2]), [true]);
  assert.deepEqual(run('has(2.5)', [1, 2]), [false]);
  assert.deepEqual(run('has(0)', null), [false]);
  assert.deepEqual(run('has("a")', null), [false]);
});

test('has refuses the wrong shapes', () => {
  fails('has(0)', { a: 1 }, 'Cannot check whether object has a number key');
  fails('has(null)', { a: 1 }, 'Cannot check whether object has a null key');
  // An array literal as the key is L08's syntax, not landed yet: drive the builtin directly.
  const hasFn = builtinOf('has', 1).fn;
  assert.throws(() => hasFn({ a: 1 }, [1]), (e) => e.name === 'JqError' && e.value === 'Cannot check whether object has a array key');
  assert.throws(() => hasFn([1, 2], [1]), (e) => e.name === 'JqError' && e.value === 'Cannot check whether array has a array key');
  fails('has("0")', [1, 2], 'Cannot check whether array has a string key');
  fails('has(null)', [1, 2], 'Cannot check whether array has a null key');
  fails('has("a")', 1, 'Cannot check whether number has a string key');
  fails('has(0)', 's', 'Cannot check whether string has a number key');
  fails('has("a")', true, 'Cannot check whether boolean has a string key');
});

test('in asks the same question with the roles swapped', () => {
  // `k | in(xs)` takes its container as an argument, and object and array literals are L08's
  // syntax, not landed yet: drive the builtin directly for the true/false paths, and end to end
  // through the parser for the one shape `.` can express.
  const inFn = builtinOf('in', 1).fn;
  assert.equal(inFn('a', { a: 1 }), true);
  assert.equal(inFn('b', { a: 1 }), false);
  assert.equal(inFn(0, [10, 20]), true);
  assert.equal(inFn(2, [10, 20]), false);
  assert.equal(inFn(-1, [10, 20]), false);
  assert.equal(inFn(0, null), false);
  assert.throws(() => inFn('a', 1), (e) => e.name === 'JqError' && e.value === 'Cannot check whether number has a string key');
  assert.throws(() => inFn(0, 's'), (e) => e.name === 'JqError' && e.value === 'Cannot check whether string has a number key');
  assert.throws(() => inFn('a', [1, 2]), (e) => e.name === 'JqError' && e.value === 'Cannot check whether array has a string key');
  assert.throws(() => inFn(null, {}), (e) => e.name === 'JqError' && e.value === 'Cannot check whether object has a null key');
  assert.throws(() => inFn(0, { 0: 1 }), (e) => e.name === 'JqError' && e.value === 'Cannot check whether object has a number key');
  fails('in(.)', { a: 1 }, 'Cannot check whether object has a object key');
});
