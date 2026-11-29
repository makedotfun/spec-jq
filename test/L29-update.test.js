import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, message) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === message);
const sameJson = (actual, expected) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));

test('update uses the first replacement and deletes empty replacements', () => {
  sameJson(run('.a |= (9, 10)', { a: 1, b: 2 }), [{ a: 9, b: 2 }]);
  sameJson(run('.a |= empty', { a: 1, b: 2 }), [{ b: 2 }]);
  assert.deepEqual(run('. |= empty', 4), [null]);
  assert.deepEqual(run('.[] |= empty', [1, 2, 3]), [[]]);
});

test('update handles nested paths and slices', () => {
  sameJson(run('.a.b |= . + 1', { a: { b: 2 } }), [{ a: { b: 3 } }]);
  assert.deepEqual(run('.[1:3] |= [8]', [0, 1, 2, 3]), [[0, 8, 3]]);
});

test('map_values transforms arrays and objects, and errors on scalar inputs', () => {
  assert.deepEqual(run('map_values(. + 1)', [1, 2]), [[2, 3]]);
  sameJson(run('map_values(if . == 2 then empty else (., 99) end)', { a: 1, b: 2, c: 3 }), [{ a: 1, c: 3 }]);
  fails('map_values(. + 1)', 12, 'Cannot iterate over number (12)');
  fails('map_values(. + 1)', null, 'Cannot iterate over null (null)');
  fails('map_values(error("bad"))', 12, 'Cannot iterate over number (12)');
});

test('path and indexing errors propagate', () => {
  fails('1 |= .', 0, 'Invalid path expression with result 1');
  fails('1 | .a |= 2', 1, 'Cannot index number with string ("a")');
});
