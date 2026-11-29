// L20-map-select: map(f), select(f) and the type selectors arrays, objects, iterables, booleans, numbers,
// strings, nulls, values and scalars, each checked against jq 1.8.2's answers and messages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('map applies the filter to each element and gathers the outputs', () => {
  assert.deepEqual(run('map(. + 1)', [1, 2, 3]), [[2, 3, 4]]);
  assert.deepEqual(run('map(.harga + 1)', [{ harga: 5 }, { harga: 7 }]), [[6, 8]]);
  assert.deepEqual(run('map(.)', []), [[]]);
  assert.deepEqual(run('map(.)', { a: 1, b: 2 }), [[1, 2]]);
  assert.deepEqual(run('map(.[])', [[1, 2], [3], []]), [[1, 2, 3]]);
  assert.deepEqual(run('map(map(. + 1))', [[1], [2, 3]]), [[[2], [3, 4]]]);
  assert.deepEqual(run('map(., .)', [1]), [[1, 1]]);
  assert.deepEqual(run('map(empty)', [1, 2]), [[]]);
  assert.deepEqual(run('1 as $x | map(. + $x)', [1, 2]), [[2, 3]]);
  const input = [{ n: 1 }, { n: 2 }];
  assert.deepEqual(run('map(.n + 1)', input), [[2, 3]]);
  assert.deepEqual(input, [{ n: 1 }, { n: 2 }]);
});

test('map on a value that cannot be iterated, and errors mid-way', () => {
  fails('1 | map(.)', null, 'Cannot iterate over number (1)');
  fails('"x" | map(.)', null, 'Cannot iterate over string ("x")');
  fails('null | map(.)', null, 'Cannot iterate over null (null)');
  fails('true | map(.)', null, 'Cannot iterate over boolean (true)');
  fails('map(. + 1)', [1, 'a'], 'string ("a") and number (1) cannot be added');
  fails('map(.a)', [1], 'Cannot index number with string ("a")');
});

test('select passes the input once per truthy output of its condition', () => {
  assert.deepEqual(run('select(.stok > 0)', { stok: 3 }), [{ stok: 3 }]);
  assert.deepEqual(run('select(.stok > 0)', { stok: 0 }), []);
  assert.deepEqual(run('.[] | select(.stok > 0)', [{ stok: 0 }, { stok: 3 }, { stok: -1 }]), [{ stok: 3 }]);
  assert.deepEqual(run('select(.a, .b)', { a: true, b: true }), [{ a: true, b: true }, { a: true, b: true }]);
  assert.deepEqual(run('select(.a, .b)', { a: true, b: false }), [{ a: true, b: false }]);
  assert.deepEqual(run('select(.a, .b)', { a: false, b: false }), []);
  assert.deepEqual(run('select(0)', 5), [5]);
  assert.deepEqual(run('select("")', 5), [5]);
  assert.deepEqual(run('select(.a)', { a: [] }), [{ a: [] }]);
  assert.deepEqual(run('select(false)', 5), []);
  assert.deepEqual(run('select(null)', 5), []);
  assert.deepEqual(run('select(., .)', 5), [5, 5]);
  assert.deepEqual(run('select(1, 2)', 5), [5, 5]);
  assert.deepEqual(run('select(empty)', 5), []);
  fails('select(. + "a")', 5, 'number (5) and string ("a") cannot be added');
});

test('the type selectors keep only values of their type', () => {
  const every = [1, 2, 'foo', [], [3, []], {}, true, false, null, '', 0];
  assert.deepEqual(run('.[] | arrays', every), [[], [3, []]]);
  assert.deepEqual(run('.[] | objects', every), [{}]);
  assert.deepEqual(run('.[] | iterables', every), [[], [3, []], {}]);
  assert.deepEqual(run('.[] | booleans', every), [true, false]);
  assert.deepEqual(run('.[] | numbers', every), [1, 2, 0]);
  assert.deepEqual(run('.[] | strings', every), ['foo', '']);
  assert.deepEqual(run('.[] | nulls', every), [null]);
  assert.deepEqual(run('.[] | values', every), [1, 2, 'foo', [], [3, []], {}, true, false, '', 0]);
  assert.deepEqual(run('.[] | scalars', every), [1, 2, 'foo', true, false, null, '', 0]);
  assert.deepEqual(run('arrays', []), [[]]);
  assert.deepEqual(run('arrays', {}), []);
  assert.deepEqual(run('objects', {}), [{}]);
  assert.deepEqual(run('iterables', 'x'), []);
  assert.deepEqual(run('values', null), []);
  assert.deepEqual(run('scalars', null), [null]);
  assert.deepEqual(run('numbers', 0), [0]);
  assert.deepEqual(run('strings', ''), ['']);
});

test('map and select compose', () => {
  assert.deepEqual(run('map(map(select(. > 1)))', [[1, 2, 3], [0, 5]]), [[[2, 3], [5]]]);
  assert.deepEqual(run('.[] | select(map(. > 0) | length > 1)', [[1, -2], [-1], [3, 4]]), [[1, -2], [3, 4]]);
  assert.deepEqual(run('map(map(select(.a == 1)))', [[{ a: 1 }, { a: 2 }], [{ a: 1 }]]), [[[{ a: 1 }], [{ a: 1 }]]]);
});
