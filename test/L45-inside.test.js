// L45-inside: inside(b) is contains turned round.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('inside: the input is inside b where b contains the input', () => {
  assert.deepEqual(run('inside("foo")', 'foobar'), [false]);
  assert.deepEqual(run('inside("foobar")', 'foo'), [true]);
  assert.deepEqual(run('inside([1,2,3])', [1, 2]), [true]);
  assert.deepEqual(run('inside([1,2])', [1, 2, 3]), [false]);
  assert.deepEqual(run('inside({"a":1,"b":2})', { a: 1 }), [true]);
  assert.deepEqual(run('inside({"a":1})', { a: 1, b: 2 }), [false]);
  assert.deepEqual(run('inside(1)', 1), [true]);
  assert.deepEqual(run('inside(2)', 1), [false]);
  assert.deepEqual(run('inside("abc")', 'abc'), [true]);
  assert.deepEqual(run('inside(null)', null), [true]);
});

test('inside: a pair of other kinds cannot have its containment checked, needle first', () => {
  fails('inside(1)', [1], 'number (1) and array ([1]) cannot have their containment checked');
  fails('inside("a")', 1, 'string ("a") and number (1) cannot have their containment checked');
});

test('inside: one call per output of the argument', () => {
  assert.deepEqual(run('inside("foo","bar")', 'foo'), [true, false]);
});
