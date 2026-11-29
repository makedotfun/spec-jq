// L45-inside: inside(b) is jq's own definition, `def inside(xs): . as $x | xs | contains($x)` — contains
// with the sides turned round, refusals included, the argument naming first as the container.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('inside turns contains round', () => {
  assert.deepEqual(run('inside("foobar")', 'foo'), [true]);
  assert.deepEqual(run('inside("foobar")', 'baz'), [false]);
  assert.deepEqual(run('inside([1, 2, 3])', [1, 2]), [true]);
  assert.deepEqual(run('inside([1, 2])', [1, 1]), [true]);
  assert.deepEqual(run('inside([1, 2])', [3]), [false]);
  assert.deepEqual(run('inside({"a": 1, "b": 2})', { a: 1 }), [true]);
  assert.deepEqual(run('inside(null)', null), [true]);
  assert.deepEqual(run('inside(1)', 1), [true]);
  assert.deepEqual(run('inside(2)', 1), [false]);
});

test('inside refuses as contains refuses, the container naming first', () => {
  fails('inside([1, 2])', 1, 'array ([1,2]) and number (1) cannot have their containment checked');
  fails('inside(1)', 'foo', 'number (1) and string ("foo") cannot have their containment checked');
  fails('inside(true)', false, 'boolean (true) and boolean (false) cannot have their containment checked');
  assert.deepEqual(run('inside(false)', false), [true]);
});
