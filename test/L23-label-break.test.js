// L23-label-break: `label $name | Q` runs Q until a `break $name` unwinds to it; the outputs before the break
// stand. A break is not an error: no `try` catches it. A break no enclosing label binds does not compile,
// unless it sits in a def the program never reaches.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const compileFails = (filter) => assert.throws(() => run(filter, null), (e) => e.name === 'JqCompileError');

test('break stops the label body, keeping earlier outputs', () => {
  assert.deepEqual(run('label $x | 1, break $x, 2', null), [1]);
  assert.deepEqual(run('label $x | 1, 2', null), [1, 2]);
  assert.deepEqual(run('label $x | .[] | if . > 1 then break $x else . end', [0, 1, 2, 3]), [0, 1]);
  assert.deepEqual(run('(label $x | (1, break $x, 2)), 3', null), [1, 3]);
});

test('nested labels: the innermost binding of the name wins', () => {
  assert.deepEqual(run('label $x | (label $x | break $x), 5', null), [5]);
  assert.deepEqual(run('label $a | (label $b | 7, break $b, 8), 5', null), [7, 5]);
  assert.deepEqual(run('label $a | (label $b | break $a), 5', null), []);
});

test('break crosses def calls to the label that encloses the def', () => {
  assert.deepEqual(run('label $x | def f: break $x; f', null), []);
  assert.deepEqual(run('label $x | def f: (1, break $x, 2); f, 9', null), [1]);
  assert.deepEqual(run('def f: label $x | (1, break $x, 2); f', null), [1]);
});

test('a break is not an error: try does not catch it, errors still propagate', () => {
  assert.deepEqual(run('label $x | (try (break $x) catch "c"), 5', null), []);
  const seen = [];
  assert.throws(() => {
    for (const v of jq('label $x | (1, error("boom"))', null)) seen.push(v);
  }, (e) => e.name === 'JqError' && e.value === 'boom');
  assert.deepEqual(seen, [1]);
});

test('labels and variables are separate namespaces', () => {
  assert.deepEqual(run('. as $x | label $x | ($x, break $x, 99)', 7), [7]);
});

test('a break with no enclosing label does not compile', () => {
  compileFails('break $x');
  compileFails('. as $foo | break $foo');
  compileFails('def f: break $x; label $x | f');
  compileFails('def g: break $x; def f: g; f');
});

test('a def the program never reaches is not label-checked', () => {
  assert.deepEqual(run('def f: break $x; 1', null), [1]);
  assert.deepEqual(run('def g: break $x; def f: g; 1', null), [1]);
});
