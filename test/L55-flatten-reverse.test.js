import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('flatten removes nesting to the given depth', () => {
  assert.deepEqual(run('flatten(0)', [1, [2, [3]]]), [[1, [2, [3]]]]);
  assert.deepEqual(run('flatten(1)', [1, [2, [3]]]), [[1, 2, [3]]]);
  assert.deepEqual(run('flatten(2)', [1, [2, [3]]]), [[1, 2, 3]]);
  assert.deepEqual(run('flatten', [1, [2, [3]]]), [[1, 2, 3]]);
  assert.deepEqual(run('flatten(0.5)', [[[1]]]), [[1]]);
  assert.deepEqual(run('flatten(1)', [[], 1]), [[1]]);
  assert.deepEqual(run('flatten(0)', []), [[]]);
  assert.deepEqual(run('flatten', []), [[]]);
});

test('flatten iterates objects to their values', () => {
  assert.deepEqual(run('flatten(0)', { a: 1, b: [2] }), [[1, [2]]]);
  assert.deepEqual(run('flatten', { a: 1 }), [[1]]);
  assert.deepEqual(run('flatten', {}), [[]]);
});

test('flatten leaves objects inside arrays untouched', () => {
  assert.equal(JSON.stringify(run('flatten', [1, { a: [2] }])), JSON.stringify([[1, { a: [2] }]]));
});

test('flatten rejects a negative depth', () => {
  assert.deepEqual(run('try flatten(-1) catch .', [1]), ['flatten depth must not be negative']);
  assert.deepEqual(run('try flatten(-0.5) catch .', [1]), ['flatten depth must not be negative']);
  assert.deepEqual(run('try flatten(null) catch .', [1]), ['flatten depth must not be negative']);
  assert.deepEqual(run('try flatten(false) catch .', [1]), ['flatten depth must not be negative']);
});

test('flatten with a non-number depth only subtracts on a nested array', () => {
  assert.deepEqual(run('flatten("a")', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('try flatten("a") catch .', [1, [2]]), ['string ("a") and number (1) cannot be subtracted']);
  assert.deepEqual(run('try flatten([]) catch .', [1, [2]]), ['array ([]) and number (1) cannot be subtracted']);
  assert.deepEqual(run('try flatten({}) catch .', [1, [2]]), ['object ({}) and number (1) cannot be subtracted']);
});

test('flatten rejects a non-iterable input', () => {
  assert.deepEqual(run('try flatten(0) catch .', 1), ['Cannot iterate over number (1)']);
  assert.deepEqual(run('try flatten(0) catch .', null), ['Cannot iterate over null (null)']);
  assert.deepEqual(run('try flatten catch .', 'abc'), ['Cannot iterate over string ("abc")']);
});

test('reverse reverses arrays shallowly', () => {
  assert.deepEqual(run('reverse', [1, 2, 3]), [[3, 2, 1]]);
  assert.deepEqual(run('reverse', [[1, 2], [3]]), [[[3], [1, 2]]]);
  assert.deepEqual(run('reverse', []), [[]]);
  assert.deepEqual(run('reverse', [1]), [[1]]);
});

test('reverse of a length-zero value is []', () => {
  assert.deepEqual(run('reverse', ''), [[]]);
  assert.deepEqual(run('reverse', null), [[]]);
  assert.deepEqual(run('reverse', {}), [[]]);
  assert.deepEqual(run('reverse', 0), [[]]);
});

test('reverse rejects other values with jq message', () => {
  assert.deepEqual(run('try reverse catch .', 'abc'), ['Cannot index string with number (2)']);
  assert.deepEqual(run('try reverse catch .', 1), ['Cannot index number with number (0)']);
  assert.deepEqual(run('try reverse catch .', -5), ['Cannot index number with number (4)']);
  assert.deepEqual(run('try reverse catch .', { a: 1, b: 2 }), ['Cannot index object with number (1)']);
  assert.deepEqual(run('try reverse catch .', true), ['boolean (true) has no length']);
  assert.deepEqual(run('try reverse catch .', false), ['boolean (false) has no length']);
});
