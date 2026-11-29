// L34-range: range(n), range(a; b) and range(a; b; step), every expectation checked against jq-1.8.2.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input = null) => [...jq(filter, input)];
const fails = (filter, value, input = null) =>
  assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('range(n) counts up from 0 to n', () => {
  assert.deepEqual(run('[range(3)]'), [[0, 1, 2]]);
  assert.deepEqual(run('[range(0)]'), [[]]);
  assert.deepEqual(run('[range(-2)]'), [[]]);
  assert.deepEqual(run('[range(100)]|length'), [100]);
});

test('a fractional n stops before it, it never rounds', () => {
  assert.deepEqual(run('[range(1.5)]'), [[0, 1]]);
  assert.deepEqual(run('[range(2.9)]'), [[0, 1, 2]]);
  assert.deepEqual(run('[range(3.5)]'), [[0, 1, 2, 3]]);
});

test('range(a; b) runs between the bounds, empty when they are the wrong way round', () => {
  assert.deepEqual(run('[range(0;3)]'), [[0, 1, 2]]);
  assert.deepEqual(run('[range(3;0)]'), [[]]);
  assert.deepEqual(run('[range(-2;0)]'), [[-2, -1]]);
  assert.deepEqual(run('[range(0;0)]'), [[]]);
  assert.deepEqual(run('[range(-0;0)]'), [[]]);
  assert.deepEqual(run('[range(0;2.5)]'), [[0, 1, 2]]);
});

test('range(a; b; step) steps toward b, and only that way', () => {
  assert.deepEqual(run('[range(0;10;3)]'), [[0, 3, 6, 9]]);
  assert.deepEqual(run('[range(10;0;-1)]'), [[10, 9, 8, 7, 6, 5, 4, 3, 2, 1]]);
  assert.deepEqual(run('[range(3;0;-1)]'), [[3, 2, 1]]);
  assert.deepEqual(run('[range(-5;5;2)]'), [[-5, -3, -1, 1, 3]]);
  assert.deepEqual(run('[range(5;-5;-2)]'), [[5, 3, 1, -1, -3]]);
  assert.deepEqual(run('[range(0;1;2)]'), [[0]]);
  assert.deepEqual(run('[range(0;10;20)]'), [[0]]);
  assert.deepEqual(run('[range(0.5;2;0.5)]'), [[0.5, 1, 1.5]]);
  assert.deepEqual(run('[range(3;0;-0.5)]'), [[3, 2.5, 2, 1.5, 1, 0.5]]);
});

test('a step of 0 ends the series at once, never forever', () => {
  assert.deepEqual(run('[range(0;10;0)]'), [[]]);
  assert.deepEqual(run('[range(0;3;0)]'), [[]]);
  assert.deepEqual(run('[range(-2;2;0)]'), [[]]);
  assert.deepEqual(run('[range(3;3;1)]'), [[]]);
  assert.deepEqual(run('[range(3;3;-1)]'), [[]]);
});

test('values accumulate through jq\'s +, so floats carry the same error as the binary', () => {
  assert.deepEqual(run('[range(0;1;0.1)]'), [[0, 0.1, 0.2, 0.30000000000000004, 0.4, 0.5, 0.6, 0.7, 0.7999999999999999, 0.8999999999999999, 0.9999999999999999]]);
  assert.deepEqual(run('[range(0;1;0.25)]'), [[0, 0.25, 0.5, 0.75]]);
  assert.deepEqual(run('[range(-1;1;0.5)]'), [[-1, -0.5, 0, 0.5]]);
});

test('every argument is a filter, the last varying outermost', () => {
  assert.deepEqual(run('[range(0,1;3,4)]'), [[0, 1, 2, 0, 1, 2, 3, 1, 2, 1, 2, 3]]);
  assert.deepEqual(run('[range((0,1);2)]'), [[0, 1, 1]]);
  assert.deepEqual(run('[range(0;(2,3))]'), [[0, 1, 0, 1, 2]]);
  assert.deepEqual(run('[range(0;4;(1,2))]'), [[0, 1, 2, 3, 0, 2]]);
});

test('the two-bound forms demand numbers, letter for letter as jq says it', () => {
  fails('[range("a")]', 'Range bounds must be numeric');
  fails('[range(null)]', 'Range bounds must be numeric');
  fails('[range([1,2])]', 'Range bounds must be numeric');
  fails('[range(true)]', 'Range bounds must be numeric');
  fails('[range("a";2)]', 'Range bounds must be numeric');
  fails('[range(0;"a")]', 'Range bounds must be numeric');
});

test('the three-bound form emits its first value and then fails on +, as the binary does', () => {
  assert.throws(
    () => run('range(0;2;"a")'),
    (e) => {
      assert.equal(e.name, 'JqError');
      assert.equal(e.value, 'number (0) and string ("a") cannot be added');
      return true;
    },
  );
  // The value 0 was already handed over when the error came, so jq prints it first; the runner keeps it in `o`.
  const seen = [];
  assert.throws(() => {
    for (const v of jq('range(0;2;"a")', null)) seen.push(v);
  }, /cannot be added/);
  assert.deepEqual(seen, [0]);
});

test('a string bound ordered above the numbers yields nothing rather than failing', () => {
  assert.deepEqual(run('[range("a";2;1)]'), [[]]);
  assert.deepEqual(run('[range(0;2;null)]'), [[]]);
});
