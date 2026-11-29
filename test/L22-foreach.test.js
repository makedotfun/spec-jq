// L22-foreach: `foreach SOURCE as $x (INIT; UPDATE)` and `foreach SOURCE as $x (INIT; UPDATE; EXTRACT)`:
// the state each item steps from, what a step emits, and how errors and empty updates behave.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const uncompilable = (filter, input) => assert.throws(() => run(filter, input), (e) => e.name === 'JqCompileError');
const partial = (filter, input) => {
  const outputs = [];
  let error = null;
  try {
    for (const value of jq(filter, input)) outputs.push(value);
  } catch (e) {
    error = e;
  }
  return { outputs, error };
};

test('accumulates, emitting each state (two-part) or each extract (three-part)', () => {
  assert.deepEqual(run('foreach .[] as $x (0; . + $x)', [1, 2, 3]), [1, 3, 6]);
  assert.deepEqual(run('foreach .[] as $x (0; . + $x; . + .)', [1, 2, 3]), [2, 6, 12]);
  assert.deepEqual(run('foreach .[] as $x (""; . + $x)', { a: 'x', b: 'y' }), ['x', 'xy']);
  assert.deepEqual(run('foreach ((1,2),(3,4)) as $x (0; . + $x)', null), [1, 3, 6, 10]);
});

test('the state the next item steps from is the LAST output of UPDATE', () => {
  assert.deepEqual(run('foreach (1,2) as $x (0; .+$x, .+10*$x)', null), [1, 10, 12, 30]);
  assert.deepEqual(run('foreach (1,2) as $x (0; .+$x, .+10*$x; . + 100)', null), [101, 110, 112, 130]);
});

test('a step whose UPDATE yields nothing emits nothing and leaves the state null', () => {
  assert.deepEqual(run('foreach (1,2,3,4) as $x (0; if $x==2 then empty else .+$x end)', null), [1, 3, 7]);
  assert.deepEqual(run('foreach (1,2) as $x (10; if $x==1 then empty else . end; .)', null), [null]);
  assert.deepEqual(run('foreach (1,2) as $x (7; empty)', null), []);
});

test('each INIT output runs the SOURCE afresh on the original input', () => {
  assert.deepEqual(run('foreach .[] as $x (0, 1; . + $x)', [1, 2]), [1, 3, 2, 4]);
  assert.deepEqual(run('foreach (1,2) as $x ((0,100); .+$x)', null), [1, 3, 101, 103]);
  assert.deepEqual(run('foreach (1,2) as $x (empty; .+$x)', null), []);
  assert.deepEqual(run('foreach empty as $x (0; .+$x)', null), []);
});

test('EXTRACT runs on the new state with the item still bound; foreach nests', () => {
  assert.deepEqual(run('foreach (1,2) as $x (0; .+$x; [$x, .])', null), [[1, 1], [2, 3]]);
  assert.deepEqual(run('[foreach (1,2) as $x (0; .+$x | foreach (10,20) as $y (0; .+$y))]', null), [[10, 30, 10, 30]]);
});

test('errors abort the foreach after the outputs before them', () => {
  fails('foreach (1,2) as $x (error("i"); .+$x)', null, 'i');
  const fromSource = partial('foreach (1, error("s"), 3) as $x (0; .+$x)', null);
  assert.deepEqual(fromSource.outputs, [1]);
  assert.equal(fromSource.error.value, 's');
  const fromUpdate = partial('foreach (1,2,3) as $x (0; if $x==2 then error("u") else .+$x end)', null);
  assert.deepEqual(fromUpdate.outputs, [1]);
  assert.equal(fromUpdate.error.value, 'u');
  const fromExtract = partial('foreach (1,2) as $x (0; .+$x; if .>1 then error("e") else . end)', null);
  assert.deepEqual(fromExtract.outputs, [1]);
  assert.equal(fromExtract.error.value, 'e');
});

test('the bound name is in scope for UPDATE and EXTRACT only, never for INIT', () => {
  uncompilable('foreach (1,2) as $x ($x; .+$x)', null);
  uncompilable('foreach (1,2) as $x (0; . + $y)', null);
  assert.deepEqual(run('10 as $base | foreach (1,2) as $x ($base; . + $x)', null), [11, 13]);
  assert.deepEqual(run('100 as $x | [foreach (1,2) as $x (0; .+$x)], $x', null), [[1, 3], 100]);
});
