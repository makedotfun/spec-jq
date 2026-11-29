// L38-entries: to_entries and from_entries.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('to_entries: an object in its own key order, an array with numeric keys', () => {
  assert.deepEqual(run('to_entries', { b: 1, a: 2 }), [[{ key: 'b', value: 1 }, { key: 'a', value: 2 }]]);
  // Integer-like keys come out in JavaScript's own order (DESIGN.md "Values"), not jq's insertion order.
  assert.deepEqual(run('to_entries', { '10': 1, '2': 2, a: 3 }), [[{ key: '2', value: 2 }, { key: '10', value: 1 }, { key: 'a', value: 3 }]]);
  assert.deepEqual(run('to_entries', {}), [[]]);
  assert.deepEqual(run('to_entries', [1, 2]), [[{ key: 0, value: 1 }, { key: 1, value: 2 }]]);
  assert.deepEqual(run('to_entries', ['x']), [[{ key: 0, value: 'x' }]]);
});

test('to_entries: anything else has no keys', () => {
  fails('to_entries', 1, 'number (1) has no keys');
  fails('to_entries', null, 'null (null) has no keys');
  fails('to_entries', 'abc', 'string ("abc") has no keys');
  fails('to_entries', true, 'boolean (true) has no keys');
});

test('from_entries: the four key spellings and the two value spellings', () => {
  assert.deepEqual(run('from_entries', [{ key: 'a', value: 1 }, { Key: 'b', Value: 2 }, { name: 'c', value: 3 }, { Name: 'd', Value: 4 }]), [{ a: 1, b: 2, c: 3, d: 4 }]);
  assert.deepEqual(run('from_entries', [{ key: 'a' }]), [{ a: null }]);
  assert.deepEqual(run('from_entries', [{ key: 'a', value: 1, extra: 9 }]), [{ a: 1 }]);
  assert.deepEqual(run('from_entries', []), [{}]);
  assert.deepEqual(run('from_entries', {}), [{}]);
});

test('from_entries: the key falls back on null and false, in spelling order', () => {
  assert.deepEqual(run('from_entries', [{ key: 'a', Key: 'b', value: 1 }]), [{ a: 1 }]);
  assert.deepEqual(run('from_entries', [{ Key: 'b', key: 'a', value: 1 }]), [{ a: 1 }]);
  assert.deepEqual(run('from_entries', [{ key: null, Key: 'b', value: 1 }]), [{ b: 1 }]);
  assert.deepEqual(run('from_entries', [{ key: false, Key: 'b', value: 1 }]), [{ b: 1 }]);
  assert.deepEqual(run('from_entries', [{ Key: null, name: 'c', value: 1 }]), [{ c: 1 }]);
  assert.deepEqual(run('from_entries', [{ name: 'a', Name: 'b', value: 1 }]), [{ a: 1 }]);
  assert.deepEqual(run('from_entries', [{ key: '', Key: 'b', value: 1 }]), [{ '': 1 }]);
});

test('from_entries: the value is read where the entry has one, whatever it is', () => {
  assert.deepEqual(run('from_entries', [{ key: 'a', value: 1, Value: 2 }]), [{ a: 1 }]);
  assert.deepEqual(run('from_entries', [{ key: 'a', Value: 2, value: 1 }]), [{ a: 1 }]);
  assert.deepEqual(run('from_entries', [{ value: null, Value: 2, key: 'a' }]), [{ a: null }]);
  assert.deepEqual(run('from_entries', [{ value: false, Value: 2, key: 'a' }]), [{ a: false }]);
  assert.deepEqual(run('from_entries', [{ key: 'a', value: 1 }, { key: 'a', value: 2 }]), [{ a: 2 }]);
});

test('from_entries: a key that is not a string, and entries that are not objects', () => {
  fails('from_entries', [{ key: 1, value: 2 }], 'Cannot use number (1) as object key');
  fails('from_entries', [{ key: null, value: 2 }], 'Cannot use null (null) as object key');
  fails('from_entries', [{ key: true, value: 2 }], 'Cannot use boolean (true) as object key');
  fails('from_entries', [{ Name: false }], 'Cannot use boolean (false) as object key');
  fails('from_entries', [{ k: 'a', v: 1 }], 'Cannot use null (null) as object key');
  fails('from_entries', [1], 'Cannot index number with string ("key")');
  fails('from_entries', ['a'], 'Cannot index string with string ("key")');
  fails('from_entries', [null], 'Cannot use null (null) as object key');
});

test('from_entries: the input is iterated as .[] is', () => {
  fails('from_entries', 1, 'Cannot iterate over number (1)');
  fails('from_entries', null, 'Cannot iterate over null (null)');
  fails('from_entries', 'abc', 'Cannot iterate over string ("abc")');
});

test('to_entries and from_entries round-trip', () => {
  assert.deepEqual(run('to_entries | from_entries', { b: 1, a: 2 }), [{ b: 1, a: 2 }]);
  assert.deepEqual(run('from_entries | to_entries', [{ key: 'a', value: 1 }]), [[{ key: 'a', value: 1 }]]);
});
