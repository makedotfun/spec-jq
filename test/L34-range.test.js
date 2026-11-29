// L34-range: range(n), range(a; b) and range(a; b; step) — bounds checking, the step's direction by jq's
// total order, lazy production and jq's repeated-addition arithmetic.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input = null) => [...jq(filter, input)];
const fails = (filter, input, value) =>
  assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('the three arities, ascending and descending', () => {
  assert.deepEqual(run('[range(5)]'), [[0, 1, 2, 3, 4]]);
  assert.deepEqual(run('[range(0; 10; 3)]'), [[0, 3, 6, 9]]);
  assert.deepEqual(run('[range(0; -5; -1)]'), [[0, -1, -2, -3, -4]]);
  assert.deepEqual(run('[range(0; 10; -1)]'), [[]]);
  assert.deepEqual(run('[range(-3)]'), [[]]);
  assert.deepEqual(run('[range(1.5; 4.5)]'), [[1.5, 2.5, 3.5]]);
});

test('argument tuples: the first argument varies slowest', () => {
  assert.deepEqual(run('[range(0,1; 3,4)]'), [[0, 1, 2, 0, 1, 2, 3, 1, 2, 1, 2, 3]]);
  assert.deepEqual(run('[range(0,1; 4,5; 1,2)]'),
    [[0, 1, 2, 3, 0, 2, 0, 1, 2, 3, 4, 0, 2, 4, 1, 2, 3, 1, 3, 1, 2, 3, 4, 1, 3]]);
  assert.deepEqual(run('[range(empty)]'), [[]]);
  assert.deepEqual(run('[range(0; 3; empty)]'), [[]]);
});

test('fractional steps accumulate by repeated addition, as jq does', () => {
  assert.deepEqual(run('[range(0; 1; 0.1)]'),
    [[0, 0.1, 0.2, 0.30000000000000004, 0.4, 0.5, 0.6, 0.7, 0.7999999999999999, 0.8999999999999999, 0.9999999999999999]]);
  assert.deepEqual(run('[range(0; 0.3; 0.1)]'), [[0, 0.1, 0.2]]);
  assert.deepEqual(run('[range(1; 0; -0.1)]').at(0).length, 11);
});

test('production is lazy: a huge span yields its first values at once', () => {
  const it = jq('range(0; 1e9; 7)', null);
  assert.deepEqual([it.next().value, it.next().value, it.next().value], [0, 7, 14]);
});

test('only the bounds are checked, per tuple, after every argument ran', () => {
  fails('range("a"; 10)', null, 'Range bounds must be numeric');
  fails('range(0; "b")', null, 'Range bounds must be numeric');
  fails('range(null)', null, 'Range bounds must be numeric');
  fails('range([1])', null, 'Range bounds must be numeric');
  // The step argument is evaluated before the check, so its error wins.
  fails('range("a"; 10; error("x"))', null, 'x');
  // A bad bound in a later tuple raises after the earlier tuples' outputs.
  assert.deepEqual(run('try range((0, "a"); 3) catch .'), [0, 1, 2, 'Range bounds must be numeric']);
});

test('the step is never checked: direction by total order, values by jq +', () => {
  assert.deepEqual(run('[range(0; 10; 0)]'), [[]]);
  assert.deepEqual(run('[range(0; 10; true)]'), [[]]);
  assert.deepEqual(run('[range(0; 0; "c")]'), [[]]);
  // A string step counts as positive: the bound is yielded, then jq's + raises.
  assert.deepEqual(run('try range(0; 10; "c") catch .'), [0, 'number (0) and string ("c") cannot be added']);
  assert.deepEqual(run('try range(10; 0; false) catch .'), [10, 'number (10) and boolean (false) cannot be added']);
  // A null step counts as negative and is the identity of +, so the bound repeats.
  const it = jq('range(10; 0; null)', null);
  assert.deepEqual([it.next().value, it.next().value, it.next().value], [10, 10, 10]);
});

test('NaN follows the total order: below every number', () => {
  assert.deepEqual(run('[range(5; 0; .)]', NaN), [[5]]);
  assert.deepEqual(run('[range(0; 5; .)]', NaN), [[]]);
  assert.deepEqual(run('[range(0; -5; .)]', NaN), [[0]]);
  const it = jq('range(.; 5)', NaN);
  assert.ok(Number.isNaN(it.next().value));
});
