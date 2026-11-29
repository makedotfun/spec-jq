// L21-alternative: `a // b` keeps the outputs of `a` that are neither false nor null, and runs `b` only when
// `a` kept none. An error of either side propagates: `//` drops false and null outputs, never errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const collect = (filter, input) => {
  const out = [];
  try {
    for (const value of jq(filter, input)) out.push(value);
  } catch (e) {
    return { out, err: e.value };
  }
  return { out, err: undefined };
};

test('keeps the left outputs that are neither false nor null, in order', () => {
  assert.deepEqual(run('(null, 2, false, 3) // 9', null), [2, 3]);
  assert.deepEqual(run('(3, 1, 2) // 9', null), [3, 1, 2]);
  assert.deepEqual(run('(0, "") // 9', null), [0, '']);
  assert.deepEqual(run('.[] // 9', [null, false, 3]), [3]);
  assert.deepEqual(run('. // "d"', []), [[]]);
  assert.deepEqual(run('.foo[] // .bar', { foo: [null, false, 3], bar: 18 }), [3]);
});

test('runs the right side only when the left kept nothing', () => {
  assert.deepEqual(run('empty // 7', null), [7]);
  assert.deepEqual(run('(null, false) // 7', null), [7]);
  assert.deepEqual(run('.a // 7', {}), [7]);
  assert.deepEqual(run('.foo[] // .bar', { foo: [], bar: 42 }), [42]);
  assert.deepEqual(run('null // (1, 2, 3)', null), [1, 2, 3]);
  assert.deepEqual(run('null // null // 3', null), [3]);
});

test('the right side is lazy: it never runs once the left produced', () => {
  assert.deepEqual(run('1 // error("boom")', null), [1]);
  assert.deepEqual(run('(1, 2) // error("boom")', null), [1, 2]);
});

test('errors propagate, after the outputs before them', () => {
  fails('error("x") // 7', null, 'x');
  fails('error("a") // error("b")', null, 'a');
  fails('false // error("b")', null, 'b');
  fails('null // error("a") // 2', null, 'a');
  fails('.[] // 7', 5, 'Cannot iterate over number (5)');
  assert.deepEqual(collect('(1, error("x"), 2) // 99', null), { out: [1], err: 'x' });
  assert.deepEqual(collect('(false, 2, error("x")) // 99', null), { out: [2], err: 'x' });
});

test('the left stream is lazy too: a stopped consumer never meets its error', () => {
  const outputs = jq('(1, error("x")) // 99', null);
  assert.deepEqual(outputs.next(), { value: 1, done: false });
});

test('with try: only try suppresses an error, // does not', () => {
  assert.deepEqual(run('try error(0) // 1', null), [1]);
  assert.deepEqual(run('try (error("x") // 5) catch .', null), ['x']);
  assert.deepEqual(run('(error("x")? // 5)', null), [5]);
});
