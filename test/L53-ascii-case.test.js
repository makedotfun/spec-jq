// L53-ascii-case: `ascii_downcase` and `ascii_upcase`, defined through explode and implode.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('only the ASCII letters move', () => {
  assert.deepEqual(run('ascii_downcase', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'), ['abcdefghijklmnopqrstuvwxyz']);
  assert.deepEqual(run('ascii_upcase', 'abcdefghijklmnopqrstuvwxyz'), ['ABCDEFGHIJKLMNOPQRSTUVWXYZ']);
  assert.deepEqual(run('ascii_downcase', 'Hello, World! 123 [XYZ]'), ['hello, world! 123 [xyz]']);
  assert.deepEqual(run('ascii_upcase', 'useful but not for é'), ['USEFUL BUT NOT FOR é']);
});

test('non-ASCII letters and astral characters keep their case', () => {
  assert.deepEqual(run('ascii_downcase', 'ÀÉÎÕÜ ß İ Σ'), ['ÀÉÎÕÜ ß İ Σ']);
  assert.deepEqual(run('ascii_upcase', 'àéî ß ſ ﬀ'), ['àéî ß ſ ﬀ']);
  assert.deepEqual(run('ascii_upcase', '😀aBc'), ['😀ABC']);
  assert.deepEqual(run('ascii_downcase', ''), ['']);
});

test('a non-string input raises explode error, as the definition through it does', () => {
  fails('ascii_downcase', 1, 'explode input must be a string');
  fails('ascii_upcase', null, 'explode input must be a string');
  fails('ascii_upcase', { a: 1 }, 'explode input must be a string');
});
