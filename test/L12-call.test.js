// L12-call: `true`, `false` and `null` as literals, the builtins `empty` and `not`, and the compile errors of
// unknown names and wrong arities, through the public API. Run with `node --test test/L12-call.test.js`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

function outputs(filter, input) {
  return [...jq(filter, input)];
}

function isCompileError(filter, input) {
  try {
    outputs(filter, input);
  } catch (err) {
    return err.name === 'JqCompileError';
  }
  return false;
}

test('true, false and null are literals', () => {
  assert.deepEqual(outputs('true', null), [true]);
  assert.deepEqual(outputs('false', null), [false]);
  assert.deepEqual(outputs('null', 42), [null]);
  assert.deepEqual(outputs('true', [1]), [true]);
  assert.deepEqual(outputs('null,1,null', 'hello'), [null, 1, null]);
  assert.deepEqual(outputs('true | not', null), [false]);
});

test('not negates jq truth: only false and null are false', () => {
  assert.deepEqual(outputs('not', true), [false]);
  assert.deepEqual(outputs('not', false), [true]);
  assert.deepEqual(outputs('not', null), [true]);
  assert.deepEqual(outputs('not', 0), [false]);
  assert.deepEqual(outputs('not', ''), [false]);
  assert.deepEqual(outputs('not', []), [false]);
  assert.deepEqual(outputs('(true, false) | not', null), [false, true]);
});

test('empty yields no outputs', () => {
  assert.deepEqual(outputs('empty', null), []);
  assert.deepEqual(outputs('empty, 1', null), [1]);
  assert.deepEqual(outputs('1, empty', null), [1]);
  assert.deepEqual(outputs('empty | 1', null), []);
  assert.deepEqual(outputs('1 | empty', null), []);
});

test('an unknown name or a wrong arity does not compile', () => {
  assert.equal(isCompileError('foo', null), true);
  assert.equal(isCompileError('foo(1; 2)', null), true);
  assert.equal(isCompileError('not(1)', null), true);
  assert.equal(isCompileError('empty(1)', null), true);
  assert.equal(isCompileError('true(1)', null), true);
  assert.equal(isCompileError('empty()', null), true);
  assert.equal(isCompileError('length(1)', null), true);
});
