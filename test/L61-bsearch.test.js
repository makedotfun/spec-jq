import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('finds a midpoint match, or encodes the insertion point', () => {
  assert.deepEqual(run('bsearch((0,1,2,3,4,5,6))', [1, 3, 5]), [-1, 0, -2, 1, -3, 2, -4]);
  assert.deepEqual(run('bsearch(null)', []), [-1]);
  assert.deepEqual(run('bsearch(1)', [1, 1, 1, 1, 1]), [2]);
});

test('uses jq ordering for mixed and structured values', () => {
  const input = [null, false, true, 0, 'z', [], [2], { a: 1, b: 2 }];
  assert.deepEqual(run('bsearch((false, "a", [2], {b: 2, a: 1}))', input), [1, -5, 6, 7]);
  assert.deepEqual(run('bsearch(("𐀀", ""))', ['', '𐀀']), [1, 0]);
});

test('evaluates the argument on the original input and propagates jq errors', () => {
  assert.deepEqual(run('bsearch(.[0])', [2, 4]), [0]);
  assert.deepEqual(run('bsearch(empty)', 'x'), []);
  assert.deepEqual(run('try bsearch(error("argument")) catch .', 'x'), ['argument']);
  assert.deepEqual(run('try bsearch(1) catch .', 'x'), ['string ("x") cannot be searched from']);
});
