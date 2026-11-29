// L37-loops: while(cond; update), until(cond; next) and repeat(f).

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('while yields each value whose cond holds, then updates', () => {
  assert.deepEqual(run('[while(. < 100; . * 2)]', 1), [[1, 2, 4, 8, 16, 32, 64]]);
  assert.deepEqual(run('[while(. < 5; . + 1)]', 1), [[1, 2, 3, 4]]);
  assert.deepEqual(run('[while(false; . + 1)]', 1), [[]]);
  assert.deepEqual(run('[while(empty; . + 1)]', 1), [[]]);
  assert.deepEqual(run('[while(. < 3; empty)]', 1), [[1]]);
  assert.deepEqual(run('[while(. < 4; (. + 1, . + 2))]', 1), [[1, 2, 3, 3]]);
  fails('[while(. < 3; error)]', 1, 1);
  fails('[while(error; . + 1)]', 1, 1);
});

test('until yields the first value whose cond holds', () => {
  assert.deepEqual(run('[.[] | [., 1] | until(.[0] < 1; [.[0] - 1, .[1] * .[0]]) | .[1]]', [1, 2, 3, 4, 5]), [[1, 2, 6, 24, 120]]);
  assert.deepEqual(run('[until(. > 3; . + 1)]', 1), [[4]]);
  assert.deepEqual(run('[until(true; . + 1)]', 1), [[1]]);
  assert.deepEqual(run('[until(empty; . + 1)]', 1), [[]]);
  assert.deepEqual(run('[until(. > 3; empty)]', 1), [[]]);
  assert.deepEqual(run('[until(. > 6; (. + 1, . + 3))]', 1), [[7, 9, 8, 7, 7, 9, 7, 9, 8, 7, 9, 8, 7]]);
  fails('[until(. > 3; error)]', 1, 1);
});

test('repeat runs f on the same input forever', () => {
  const it = jq('repeat(. + 1)', 1)[Symbol.iterator]();
  assert.deepEqual([it.next().value, it.next().value, it.next().value], [2, 2, 2]);
  const pairs = jq('repeat((1, 2))', null)[Symbol.iterator]();
  assert.deepEqual([pairs.next().value, pairs.next().value, pairs.next().value], [1, 2, 1]);
  fails('repeat(error)', 1, 1);
});

test('long chains do not overflow the stack', () => {
  assert.deepEqual(run('[until(. > 100000; . + 1)]', 0), [[100001]]);
  assert.deepEqual(run('[while(. < 50000; . + 1)] | length', 0), [50000]);
});
