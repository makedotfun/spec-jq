// L30-assign: plain assignment `a = b`, one whole new value for each output of b. Every case below is a
// public example from examples/L30-assign.json, plus the ordering and error-order cases probed on jq 1.8.2:
// the right side's outputs are outermost (each sets every path), the right side runs on the original input,
// and it drives, so an empty right side gathers no path and raises no path error.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const failsAfter = (filter, input, outputs, value) => {
  const got = [];
  assert.throws(() => { for (const out of jq(filter, input)) got.push(JSON.parse(JSON.stringify(out))); },
    (e) => { try { assert.equal(e.name, 'JqError'); assert.equal(JSON.stringify(e.value), JSON.stringify(value)); return true; } catch { return false; } });
  assert.deepEqual(got, outputs);
};

test('sets a field, an index and a nested path, creating what is missing', () => {
  assert.deepEqual(run('.message = "goodbye"', { message: 'hello' }), [{ message: 'goodbye' }]);
  assert.deepEqual(run('.foo = .bar', { bar: 42 }), [{ foo: 42, bar: 42 }]);
  assert.deepEqual(run('.[2][3] = 1', [4]), [[4, null, [null, null, null, 1]]]);
  assert.deepEqual(run('.foo[2].bar = 1', { foo: [11], bar: 42 }), [{ foo: [11, null, { bar: 1 }], bar: 42 }]);
  assert.deepEqual(run('.[1] = 5', null), [[null, 5]]);
  assert.deepEqual(run('. = 5', null), [5]);
  assert.deepEqual(run('.a = .b', {}), [{ a: null }]);
});

test('negative indices count from the end of the array', () => {
  assert.deepEqual(run('.[-1] = 5', [0, 1, 2]), [[0, 1, 5]]);
  assert.deepEqual(run('.[-2] = 5', [0, 1, 2]), [[0, 5, 2]]);
});

test('a slice is replaced by each output of the right side', () => {
  assert.deepEqual(run('.[2:4] = ([], ["a","b"], ["a","b","c"])', [0, 1, 2, 3, 4, 5, 6, 7]), [
    [0, 1, 4, 5, 6, 7],
    [0, 1, 'a', 'b', 4, 5, 6, 7],
    [0, 1, 'a', 'b', 'c', 4, 5, 6, 7],
  ]);
  assert.deepEqual(run('.[0:2] = [9]', [1, 2, 3, 4]), [[9, 3, 4]]);
});

test('the right side is outermost: every path takes the same value per output', () => {
  assert.deepEqual(run('.[1,2] = (10, 20)', [0, 1, 2]), [[0, 10, 10], [0, 20, 20]]);
  assert.deepEqual(run('(.a, .b) = (1, 2)', {}), [{ a: 1, b: 1 }, { a: 2, b: 2 }]);
  assert.deepEqual(run('.[] = (10, 20)', [1, 2, 3]), [[10, 10, 10], [20, 20, 20]]);
  assert.deepEqual(run('. = (1, 2)', null), [1, 2]);
});

test('the right side runs on the original input', () => {
  assert.deepEqual(run('.[0] = (.[1], .[2])', [1, 2, 3]), [[2, 2, 3], [3, 2, 3]]);
  assert.deepEqual(run('.a = (.b = 1)', {}), [{ a: { b: 1 } }]);
});

test('paths through calls, pipes and bindings', () => {
  assert.deepEqual(run('def x: .[1,2]; x = 10', [0, 1, 2]), [[0, 10, 10]]);
  assert.deepEqual(run('(.a | .b) = 1', { a: {} }), [{ a: { b: 1 } }]);
  assert.deepEqual(run('(.a as $x | .b) = "b"', { a: null, b: null }), [{ a: null, b: 'b' }]);
  assert.deepEqual(run('.[] | .error = "no, it\'s OK"', [{ error: true }]), [{ error: "no, it's OK" }]);
});

test('an empty right side yields nothing', () => {
  assert.deepEqual(run('.a = empty', {}), []);
  assert.deepEqual(run('.[{}] = empty', null), []);
  assert.deepEqual(run('(1 | .a) = empty', null), []);
});

test('path errors', () => {
  assert.deepEqual(run('try (.foo[-1] = 0) catch .', null), ['Out of bounds negative array index']);
  assert.deepEqual(run('try (.foo[-2] = 0) catch .', null), ['Out of bounds negative array index']);
  assert.deepEqual(run('try (.[999999999] = 0) catch .', null), ['Array index too large']);
  assert.deepEqual(run('try ("foobar" | .[1.5:3.5] = "xyz") catch .', null), ['Cannot update string slices']);
  assert.deepEqual(run('try ((map(select(.a == 1))[].b) = 10) catch .', [{ a: 0 }, { a: 1 }]), [
    'Invalid path expression near attempt to iterate through [{"a":1}]',
  ]);
  assert.deepEqual(run('try (1 = 2) catch .', null), ['Invalid path expression with result 1']);
  assert.deepEqual(run('(.[{}] = 0)?', null), []);
  fails('.[0] = 5', 42, 'Cannot index number with number (0)');
  fails('.a = 5', [1], 'Cannot index array with string ("a")');
});

test('the right side drives: its error beats the path error, its emptiness swallows it', () => {
  assert.deepEqual(run('try (.[{}] = error) catch .', null), [null]);
  assert.deepEqual(run('try ((1 | .a) = error) catch .', null), [null]);
  failsAfter('.a = (1, error)', {}, [{ a: 1 }], {});
});
