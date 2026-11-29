// L39-with-entries: with_entries(f) is to_entries | map(f) | from_entries.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('with_entries: rebuild each entry and put it back', () => {
  assert.deepEqual(run('with_entries({key: (.key | ascii_upcase), value: .value})', { a: 1, b: 2 }), [{ A: 1, B: 2 }]);
  assert.deepEqual(run('with_entries({key: .key, value: (.value + 10)})', { a: 1 }), [{ a: 11 }]);
  assert.deepEqual(run('with_entries({key: ("KEY_" + .key), value: .value})', { a: 1, b: 2 }), [{ KEY_a: 1, KEY_b: 2 }]);
  assert.deepEqual(run('with_entries(.key as $k | {key: $k, value: 100})', { a: 1 }), [{ a: 100 }]);
});

test('with_entries: an entry f drops is gone, one f multiplies is kept', () => {
  assert.deepEqual(run('with_entries(select(.key == "a"))', { a: 1, b: 2 }), [{ a: 1 }]);
  assert.deepEqual(run('with_entries(empty)', { a: 1 }), [{}]);
  assert.deepEqual(run('with_entries(., {key: (.key + "!"), value: .value})', { a: 1 }), [{ a: 1, 'a!': 1 }]);
});

test('with_entries: errors of f and of the rebuild propagate', () => {
  fails('with_entries({key: 1, value: 2})', { a: 1 }, 'Cannot use number (1) as object key');
  fails('with_entries({key: null, value: 2})', { a: 1 }, 'Cannot use null (null) as object key');
  fails('with_entries({value: 2})', { a: 1 }, 'Cannot use null (null) as object key');
  fails('with_entries(.)', 1, 'number (1) has no keys');
  assert.throws(() => run('with_entries(error)', { a: 1 }), (e) => e.name === 'JqError' && e.value && e.value.key === 'a');
});

test('with_entries: .key, .value outputs are themselves entries to rebuild', () => {
  fails('with_entries(.key, .value)', { a: 1, b: 2 }, 'Cannot index string with string ("key")');
});
