// L33-add-any-all: add, add(f), any, any(c), any(g; c), all, all(c) and all(g; c).

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => {
  if (e.name !== 'JqError') return false;
  try {
    assert.deepEqual(e.value, value);
    return true;
  } catch {
    return false;
  }
});

test('add: the sum of the input values with +, from null', () => {
  assert.deepEqual(run('add', []), [null]);
  assert.deepEqual(run('add', [1, 2, 3]), [6]);
  assert.deepEqual(run('add', ['a', 'b', 'c']), ['abc']);
  assert.deepEqual(run('add', [[3], [4, 5], [6]]), [[3, 4, 5, 6]]);
  assert.deepEqual(run('add', [{ a: 1 }, { b: 2 }, { a: 3 }]), [{ a: 3, b: 2 }]);
  assert.deepEqual(run('add', [null]), [null]);
  assert.deepEqual(run('add', [null, 1]), [1]);
  assert.deepEqual(run('add', { a: 1, b: 2 }), [3]);
  assert.deepEqual(run('add', [1.5, 2.5]), [4]);
  assert.deepEqual(run('add', [0, -0]), [0]);
  assert.deepEqual(run('map(add)', [[], [1, 2, 3], ['a', 'b', 'c'], [[3], [4, 5], [6]], [{ a: 1 }, { b: 2 }, { a: 3 }]]), [[null, 6, 'abc', [3, 4, 5, 6], { a: 3, b: 2 }]]);
});

test('add: a non-iterable input cannot be added', () => {
  fails('add', 1, 'Cannot iterate over number (1)');
  fails('add', null, 'Cannot iterate over null (null)');
  fails('add', 'ab', 'Cannot iterate over string ("ab")');
  fails('add', ['a', 1], 'string ("a") and number (1) cannot be added');
});

test('add(f): the sum of f outputs with +, from null', () => {
  assert.deepEqual(run('add(.arr[])', { arr: [] }), [null]);
  assert.deepEqual(run('add(.arr[])', { arr: [1, 2, 3] }), [6]);
  assert.deepEqual(run('add({(.[]):1}) | keys', ['a', 'a', 'b', 'a', 'd', 'b', 'd', 'a', 'd']), [['a', 'b', 'd']]);
  assert.deepEqual(run('add(.[1])', [1, 2]), [2]);
  assert.deepEqual(run('add(empty)', [1, 2]), [null]);
  assert.deepEqual(run('add(.[] | . * 2)', [1, 2, 3]), [12]);
  assert.deepEqual(run('add(.)', [1, 2, 3]), [[1, 2, 3]]);
});

test('any and all: a truthy element, or all elements truthy', () => {
  assert.deepEqual(run('[any,all]', []), [[false, true]]);
  assert.deepEqual(run('[any,all]', [true]), [[true, true]]);
  assert.deepEqual(run('[any,all]', [false]), [[false, false]]);
  assert.deepEqual(run('[any,all]', [true, false]), [[true, false]]);
  assert.deepEqual(run('[any,all]', [null, null, true]), [[true, false]]);
  assert.deepEqual(run('any', [0]), [true]);
  assert.deepEqual(run('all', [0]), [true]);
  assert.deepEqual(run('any', [null]), [false]);
  assert.deepEqual(run('all', [null]), [false]);
  assert.deepEqual(run('any', { a: false }), [false]);
  assert.deepEqual(run('all', { a: true }), [true]);
  assert.deepEqual(run('any', {}), [false]);
  assert.deepEqual(run('all', {}), [true]);
});

test('any(c) and all(c): the condition over the input values', () => {
  assert.deepEqual(run('any(not)', []), [false]);
  assert.deepEqual(run('all(not)', []), [true]);
  assert.deepEqual(run('any(not)', [false]), [true]);
  assert.deepEqual(run('all(not)', [false]), [true]);
  assert.deepEqual(run('any(. > 1)', [1, 2, 3]), [true]);
  assert.deepEqual(run('all(. > 1)', [1, 2, 3]), [false]);
  assert.deepEqual(run('any(. > 5)', [1, 2, 3]), [false]);
});

test('any(g; c) and all(g; c): the condition over the generator outputs', () => {
  assert.deepEqual(run('. as $dot|any($dot[];not)', [1, 2, 3, 4, true, false, 1, 2, 3, 4, 5]), [true]);
  assert.deepEqual(run('. as $dot|any($dot[];not)', [1, 2, 3, 4, true]), [false]);
  assert.deepEqual(run('. as $dot|all($dot[];.)', [1, 2, 3, 4, true, false, 1, 2, 3, 4, 5]), [false]);
  assert.deepEqual(run('. as $dot|all($dot[];.)', [1, 2, 3, 4, true]), [true]);
  assert.deepEqual(run('any(1, 2; . > 1)', 'x'), [true]);
  assert.deepEqual(run('all(1, 2; . > 1)', 'x'), [false]);
});

test('any and all: every condition output counts, and one that yields nothing decides nothing', () => {
  assert.deepEqual(run('any(.; true, false)', [1]), [true]);
  assert.deepEqual(run('any(.; false, true)', [1]), [true]);
  assert.deepEqual(run('all(.; true, false)', [1]), [false]);
  assert.deepEqual(run('all(.; false, true)', [1]), [false]);
  assert.deepEqual(run('any(.; empty)', [1]), [false]);
  assert.deepEqual(run('all(.; empty)', [1]), [true]);
});

test('any and all: the first deciding output stops the scan, errors after it never run', () => {
  assert.deepEqual(run('any(true, error; .)', 'badness'), [true]);
  assert.deepEqual(run('all(false, error; .)', 'badness'), [false]);
  assert.deepEqual(run('any(1, error; .)', [1]), [true]);
  assert.deepEqual(run('any(.; true, error)', [1]), [true]);
  assert.deepEqual(run('all(.; false, error)', [1]), [false]);
});

test('any and all: an error before the decision propagates', () => {
  fails('any(.; error)', [1], [1]);
  fails('all(.; error)', [1], [1]);
  fails('all(1, error; .)', [1], [1]);
  fails('all(0, error; .)', [1], [1]);
  fails('any(false, error; .)', [false], [false]);
  fails('add(error)', [1], [1]);
  fails('add(.[] | error)', [1, 2], 1);
});
