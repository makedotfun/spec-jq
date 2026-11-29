// L25-destructure-alt: `?//` alternatives in destructuring — the next pattern on a match or body error, every
// variable bound. Every expected value is what jq-1.8.2 answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const refuses = (filter) => assert.throws(() => run(filter, null), (e) => e.name === 'JqCompileError');

/** The outputs yielded before the error, and the error itself: jq keeps the outputs a retried alternative made. */
const failsAfter = (filter, input) => {
  const outputs = [];
  const it = jq(filter, input);
  let thrown = null;
  for (;;) {
    try {
      const step = it.next();
      if (step.done) break;
      outputs.push(JSON.parse(JSON.stringify(step.value)));
    } catch (e) {
      thrown = e;
      break;
    }
  }
  return { outputs, thrown };
};

test('the first alternative binds when it matches', () => {
  assert.deepEqual(run('. as [$a] ?// $a | $a', [1]), [1]);
  assert.deepEqual(run('. as {a: $x} ?// $x | $x', { a: 5 }), [5]);
  assert.deepEqual(run('. as $a ?// $b | $a', 5), [5]);
  assert.deepEqual(run('. as [$a, $b] ?// $a | [$a, $b]', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('. as [$a] ?// $a | $a, $a', [1]), [1, 1]);
});

test('a match error retries the next alternative', () => {
  assert.deepEqual(run('. as [$a] ?// $a | $a', 1), [1]);
  assert.deepEqual(run('. as {a: $x} ?// $x | $x', 1), [1]);
  assert.deepEqual(run('. as [$a] ?// [$a, $b] ?// $a | [$a, $b]', 1), [[1, null]]);
  assert.deepEqual(run('. as [$a] ?// [$a] ?// $a | $a', 1), [1]);
  assert.deepEqual(run('. as {(error("k")): $v} ?// $v | $v', {}), [{}]);
});

test('every variable of every alternative is bound, null where its alternative does not bind it', () => {
  assert.deepEqual(run('. as [$a] ?// {b: $b} | [$a, $b]', [1]), [[1, null]]);
  assert.deepEqual(run('. as [$a] ?// {b: $b} | [$a, $b]', { b: 2 }), [[null, 2]]);
  assert.deepEqual(run('. as [$a, $b] ?// $a | [$a, $b]', [1]), [[1, null]]);
  assert.deepEqual(run('. as [$a] ?// [$b] ?// $c | [$a, $b, $c]', 1), [[null, null, 1]]);
  assert.deepEqual(run('. as {a: $x} ?// $x | $x', { b: 1 }), [null]);
});

test('an outer variable is nulled when the chosen alternative does not bind it', () => {
  assert.deepEqual(run('5 as $a | [1] as [$b] ?// $a | [$a, $b]', 5), [[null, 1]]);
  assert.deepEqual(run('5 as $a | 1 as [$b] ?// $a | [$a, $b]', 5), [[1, null]]);
});

test('an error in the body retries the next alternative', () => {
  assert.deepEqual(run('. as [$a] ?// $a | if $a == 1 then error("x") else $a end', [1]), [[1]]);
  assert.deepEqual(run('. as [$a] ?// $a | if $a | type == "array" then error("arr") else $a end', 5), [5]);
  assert.deepEqual(run('5 as $a | [9] as [$a] ?// $a | if $a == 9 then error("e") else $a end', 5), [[9]]);
});

test('outputs already yielded stay, and the last alternative error propagates', () => {
  const { outputs, thrown } = failsAfter('. as [$a] ?// $a | ($a, error("x"))', [1]);
  assert.deepEqual(outputs, [1, [1]]);
  assert.equal(thrown.name, 'JqError');
  assert.equal(thrown.value, 'x');
  fails('. as [$a] ?// $a | error("boom")', [1], 'boom');
  const { outputs: o2, thrown: t2 } = failsAfter('. as [$a] ?// $a | error({x: 1})', [1]);
  assert.deepEqual(o2, []);
  assert.equal(t2.name, 'JqError');
  assert.deepEqual(JSON.parse(JSON.stringify(t2.value)), { x: 1 });
  assert.deepEqual(run('try (. as [$a] ?// $a | error("z")) catch .', [1]), ['z']);
});

test('a match that binds nothing retries nothing', () => {
  assert.deepEqual(run('. as {(empty): $v} ?// $v | $v', { a: 1 }), []);
  assert.deepEqual(run('. as [$a] ?// $a | empty', [1]), []);
});

test('a body error abandons the alternative, not just the one binding', () => {
  assert.deepEqual(
    run('. as {("a","b"): $x} ?// $x | if $x == 1 then error("e") else $x end', { a: 1, b: 2 }),
    [{ a: 1, b: 2 }],
  );
  assert.deepEqual(run('. as {("a","b"): $x} ?// $x | $x', { a: 1, b: 2 }), [1, 2]);
});

test('alternatives bind in reduce and foreach, and nest', () => {
  assert.deepEqual(run('reduce .[] as [$a] ?// $a (0; . + $a)', [[1], [2], 3]), [6]);
  assert.deepEqual(run('[foreach .[] as [$a] ?// $a (0; . + $a)]', [[1], [2], 3]), [[1, 3, 6]]);
  assert.deepEqual(run('. as [$a] ?// $a | . as [$b] ?// $b | [$a, $b]', [[1]]), [[[1], [1]]]);
});

test('a missing pattern is a compile error', () => {
  refuses('. as [$a] ?// | $a');
  refuses('. as ?// $a | $a');
});
