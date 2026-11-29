// L33-add-any-all: `add`, `add(f)`, `any` and `all` in their 0-, 1- and 2-argument forms,
// with jq's short-circuit and error rules (jq 1.8.2, src/builtin.jq).

import { test } from 'node:test';
import assert from 'node:assert'; // non-strict: the tree's objects have null prototypes
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('add folds the elements, null is the identity', () => {
  assert.deepEqual(run('add', [1, 2, 3]), [6]);
  assert.deepEqual(run('add', []), [null]);
  assert.deepEqual(run('add', [null, 1]), [1]);
  assert.deepEqual(run('add', [null]), [null]);
  assert.deepEqual(run('add', ['a', 'b']), ['ab']);
  assert.deepEqual(run('add', [[1], [2, 3]]), [[1, 2, 3]]);
  assert.deepEqual(run('add', [{ a: 1 }, { b: 2 }, { a: 3 }]), [{ a: 3, b: 2 }]);
  assert.deepEqual(run('add', { a: 1, b: 2 }), [3]);
  assert.deepEqual(run('add', { a: [1] }), [[1]]);
  assert.deepEqual(run('map(add)', [[], [1, 2], ['a']]), [[null, 3, 'a']]);
});

test('add errors on values that cannot be iterated or added', () => {
  fails('add', 1, 'Cannot iterate over number (1)');
  fails('add', null, 'Cannot iterate over null (null)');
  fails('add', 'ab', 'Cannot iterate over string ("ab")');
  fails('add', [1, 'a'], 'number (1) and string ("a") cannot be added');
  fails('add', [[1], 'a'], 'array ([1]) and string ("a") cannot be added');
  fails('add', [{}, []], 'object ({}) and array ([]) cannot be added');
  fails('add', [true, false], 'boolean (true) and boolean (false) cannot be added');
});

test('add(f) folds the outputs of f', () => {
  assert.deepEqual(run('add(.[])', [1, 2, 3]), [6]);
  assert.deepEqual(run('add(.[] * 2)', [1, 2, 3]), [12]);
  assert.deepEqual(run('add(.[], 10)', [1, 2, 3]), [16]);
  assert.deepEqual(run('add(empty)', [1, 2, 3]), [null]);
  assert.deepEqual(run('add(.a[])', { a: [1, 2] }), [3]);
  fails('add(.[])', [[1], 'a'], 'array ([1]) and string ("a") cannot be added');
  fails('add(error("boom"))', [1], 'boom');
});

test('any and all over the elements, empty means false and true', () => {
  assert.deepEqual(run('any', []), [false]);
  assert.deepEqual(run('all', []), [true]);
  assert.deepEqual(run('any', [false, null]), [false]);
  assert.deepEqual(run('any', [false, 0]), [true]);
  assert.deepEqual(run('any', [null]), [false]);
  assert.deepEqual(run('all', [null]), [false]);
  assert.deepEqual(run('all', [0, '', []]), [true]);
  assert.deepEqual(run('[any, all]', [true, false]), [[true, false]]);
  assert.deepEqual(run('[any, all]', [false]), [[false, false]]);
  assert.deepEqual(run('[any, all]', [true]), [[true, true]]);
  assert.deepEqual(run('any', { a: false, b: true }), [true]);
  assert.deepEqual(run('all', { a: 1, b: null }), [false]);
  fails('any', 1, 'Cannot iterate over number (1)');
  fails('all', null, 'Cannot iterate over null (null)');
});

test('any(c) and all(c) test each element', () => {
  assert.deepEqual(run('any(. > 2)', [1, 5]), [true]);
  assert.deepEqual(run('any(. > 5)', [1, 2]), [false]);
  assert.deepEqual(run('all(. < 3)', [1, 2]), [true]);
  assert.deepEqual(run('all(. < 3)', [1, 5]), [false]);
  assert.deepEqual(run('any(not)', [false]), [true]);
  assert.deepEqual(run('any(not)', [true]), [false]);
  assert.deepEqual(run('all(not)', [false]), [true]);
  assert.deepEqual(run('all(not)', []), [true]);
});

test('any(g; c) and all(g; c) over a generator', () => {
  assert.deepEqual(run('any(.[]; . > 2)', [1, 5]), [true]);
  assert.deepEqual(run('any(.[]; . > 5)', [1, 2]), [false]);
  assert.deepEqual(run('all(.[]; . < 3)', [1, 2]), [true]);
  assert.deepEqual(run('all(.[]; . < 3)', [1, 5]), [false]);
  assert.deepEqual(run('any(empty; .)', [1]), [false]);
  assert.deepEqual(run('all(empty; .)', [1]), [true]);
  assert.deepEqual(run('. as $dot | any($dot[]; not)', [1, 2, false]), [true]);
  assert.deepEqual(run('. as $dot | any($dot[]; not)', [1, 2, true]), [false]);
  assert.deepEqual(run('. as $dot | all($dot[]; .)', [1, 2, 3]), [true]);
  assert.deepEqual(run('. as $dot | all($dot[]; .)', [1, 2, false]), [false]);
});

test('a condition may yield several outputs; any takes one truthy, all one falsy', () => {
  assert.deepEqual(run('any(.[0]; (. == 2, true))', [1]), [true]);
  assert.deepEqual(run('all(.[0]; (. == 1, false))', [1]), [false]);
  assert.deepEqual(run('any(.[]; (. > 10, . < 0))', [5]), [false]);
  assert.deepEqual(run('any(.[]; (. < 10, . > 100))', [5]), [true]);
});

test('both stop as soon as the answer is known, and errors on the way propagate', () => {
  assert.deepEqual(run('any(true, error; .)', [1]), [true]);
  assert.deepEqual(run('all(false, error; .)', [1]), [false]);
  fails('any(.[0]; error("boom"), true)', [1, 2], 'boom');
  fails('all(.[0]; error("boom"))', [1, 2], 'boom');
  fails('any(.[0]; (false, error("boom")))', [3], 'boom');
  fails('all(.[0]; (true, error("boom")))', [3], 'boom');
  fails('any(1; error("boom"))', [1], 'boom');
});
