// L07-iterate: iteration, `.[]` and `.[]?` over arrays and objects.
// Cases mirror the public example in examples/L07-iterate.json and the
// oracle cases for this leaf (jq 1.8.2 behaviour). Outputs are compared as
// JSON text so object prototypes do not matter.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq, JqError } from '../src/index.js';
import { entriesOf } from '../src/eval/iterate.js';

function outputs(filter, input) {
  return [...jq(filter, input)];
}

function errorValue(filter, input) {
  try {
    outputs(filter, input);
  } catch (error) {
    if (error instanceof JqError) return error.value;
    throw error;
  }
  return null;
}

function runOrError(filter, input) {
  const found = [];
  try {
    for (const value of jq(filter, input)) found.push(value);
  } catch (error) {
    if (error instanceof JqError) return { outputs: found, error: error.value };
    throw error;
  }
  return { outputs: found, error: null };
}

function same(actual, expected) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected));
}

test('public example: array elements in order', () => {
  same(outputs('.[]', [1, 2, 3]), [1, 2, 3]);
});

test('object values in insertion order', () => {
  same(outputs('.[]', { b: 1, a: 2 }), [1, 2]);
});

test('empty array and empty object yield nothing', () => {
  same(outputs('.[]', []), []);
  same(outputs('.[]', {}), []);
});

test('mixed values pass through unchanged', () => {
  same(outputs('.[]', [null, false, 0, '', [], {}]), [null, false, 0, '', [], {}]);
});

test('nested arrays yield their elements', () => {
  same(outputs('.[]', [[1, 2], [3]]), [[1, 2], [3]]);
});

test('non-iterable values raise the jq 1.8.2 error', () => {
  assert.equal(errorValue('.[]', null), 'Cannot iterate over null (null)');
  assert.equal(errorValue('.[]', 1), 'Cannot iterate over number (1)');
  assert.equal(errorValue('.[]', 'abc'), 'Cannot iterate over string ("abc")');
  assert.equal(errorValue('.[]', true), 'Cannot iterate over boolean (true)');
});

test('optional form swallows only the iteration error', () => {
  same(outputs('.[]?', null), []);
  same(outputs('.[]?', 1), []);
  same(outputs('.[]?', 'abc'), []);
  same(outputs('.[]?', true), []);
  same(outputs('.[]?', { a: 1 }), [1]);
});

test('optional form keeps working values from a multi-output target', () => {
  // The target yields the input array, then each of its elements; the
  // optional form iterates the array and swallows the scalars.
  same(outputs('(., .[]) | .[]?', [1, 2]), [1, 2]);
});

test('plain form yields outputs before the error, then raises', () => {
  const result = runOrError('(., .[]) | .[]', [1, 2]);
  same(result.outputs, [1, 2]);
  assert.equal(result.error, 'Cannot iterate over number (1)');
});

test('entriesOf returns key-value pairs in order', () => {
  same(entriesOf([10, 20]), [[0, 10], [1, 20]]);
  same(entriesOf({ a: 1, b: 2 }), [['a', 1], ['b', 2]]);
});

test('entriesOf raises the same error for non-iterables', () => {
  try {
    entriesOf(null);
  } catch (error) {
    assert.equal(error.value, 'Cannot iterate over null (null)');
    return;
  }
  assert.fail('entriesOf(null) should throw');
});
