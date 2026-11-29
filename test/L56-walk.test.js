// L56-walk: walk(f), against jq 1.8.2's answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

// The tree's objects have a null prototype, so the JSON round trip normalises them to plain
// objects before comparing (the pattern of test/L08-collections.test.js).
const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));

test('walk with the identity leaves a value alone', () => {
  assert.deepEqual(run('walk(.)', { x: 0 }), [{ x: 0 }]);
  assert.deepEqual(run('walk(.)', [1, [2, { a: 3 }]]), [[1, [2, { a: 3 }]]]);
  assert.deepEqual(run('walk(.)', 5), [5]);
  assert.deepEqual(run('walk(.)', 's'), ['s']);
  assert.deepEqual(run('walk(.)', null), [null]);
});

test('walk applies its argument to every node, leaves first', () => {
  assert.deepEqual(run('walk(1)', { x: 0 }), [1]);
  assert.deepEqual(run('[walk(.,1)]', { x: 0 }), [[{ x: 0 }, 1]]);
  assert.deepEqual(run('walk(if type == "number" then . + 10 else . end)', { a: [1, 2], b: { c: 3 } }), [{ a: [11, 12], b: { c: 13 } }]);
  assert.deepEqual(run('walk(if type == "number" then .*2 else . end)', [1, [2, 3]]), [[2, [4, 6]]]);
  assert.deepEqual(run('walk(if type == "string" then ascii_upcase else . end)', { k: 'a' }), [{ k: 'A' }]);
});

test('an object takes the first output of the walk on each value', () => {
  assert.deepEqual(run('walk(if . == 1 then (10,20) else . end)', { a: 1 }), [{ a: 10 }]);
  assert.deepEqual(run('[walk(., .)]', { a: 1 }), [[{ a: 1 }, { a: 1 }]]);
  assert.deepEqual(run('[walk(., .)]', [1]), [[[1, 1], [1, 1]]]);
});

test('an empty walk deletes an object key and drops an array element', () => {
  assert.deepEqual(run('walk(if . == 1 then empty else . end)', { a: 1, b: 2 }), [{ b: 2 }]);
  assert.deepEqual(run('walk(if . == 1 then empty else . end)', [1, 2]), [[2]]);
});

test('walk keeps an object key order', () => {
  assert.deepEqual(run('walk(.)', { b: 1, a: 2 }), [{ b: 1, a: 2 }]);
  assert.deepEqual(Object.keys(run('walk(if type == "number" then . + 1 else . end)', { z: 1, m: 2, a: 3 })[0]), ['z', 'm', 'a']);
});
