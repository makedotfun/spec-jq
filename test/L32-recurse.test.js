// L32-recurse: `..` and recurse/0/1/2 walk a value depth first, the input first, lazily, and work as path
// expressions. while/until are not here: they are L37-loops' builtins (src/builtins/loops.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));

test('descends depth first, the input first, over arrays and objects alike', () => {
  const input = [1, [[2]], { a: [1] }];
  const all = [input, 1, [[2]], [2], 2, { a: [1] }, [1], 1];
  assert.deepEqual(run('[..]', input), [all]);
  assert.deepEqual(run('[recurse]', input), [all]);
  assert.deepEqual(run('[recurse(.[]?)]', { x: [1, { y: 2 }] }), [
    [{ x: [1, { y: 2 }] }, [1, { y: 2 }], 1, { y: 2 }, 2],
  ]);
});

test('a scalar or null is its own whole descent', () => {
  assert.deepEqual(run('[..]', null), [[null]]);
  assert.deepEqual(run('[recurse]', 5), [[5]]);
  assert.deepEqual(run('[..]', 's'), [['s']]);
});

test('recurse(f) descends into each output of f in turn', () => {
  assert.deepEqual(run('[recurse(if . > 0 then . - 1 else empty end)]', 5), [[5, 4, 3, 2, 1, 0]]);
  assert.deepEqual(run('[recurse(.a?)]', { a: { a: { a: 1 } } }), [
    [{ a: { a: { a: 1 } } }, { a: { a: 1 } }, { a: 1 }, 1],
  ]);
});

test('recurse(f; condition) descends only where condition passes the output', () => {
  assert.deepEqual(run('[recurse(.[]?; type == "array")]', [[1], [2, [3]]]), [
    [[[1], [2, [3]]], [1], [2, [3]], [3]],
  ]);
  assert.deepEqual(run('[recurse(.[]?; false)]', [1, [2]]), [[[1, [2]]]]);
});

test('an output condition passes twice is descended into twice', () => {
  assert.deepEqual(run('[recurse(.[]?; true, true)]', [1, [2]]), [
    [[1, [2]], 1, 1, [2], 2, 2, [2], 2, 2],
  ]);
});

test('the walk is lazy: a stopped consumer never runs the rest', () => {
  assert.deepEqual(run('[limit(3; recurse(.[]?))]', [[1, [2, [3]]]]), [
    [[[1, [2, [3]]]], [1, [2, [3]]], 1],
  ]);
});

test('an error of f raises after the outputs before it', () => {
  assert.deepEqual(run('[try recurse(error("boom")) catch .]', 1), [[1, 'boom']]);
  assert.throws(
    () => run('recurse(error("boom"))', 1),
    (e) => e.name === 'JqError' && e.value === 'boom',
  );
});

test('works in path mode: path(..) and path(recurse)', () => {
  assert.deepEqual(run('[path(..)]', { a: { b: 1 } }), [[[], ['a'], ['a', 'b']]]);
  assert.deepEqual(run('[path(recurse)]', { a: [1] }), [[[], ['a'], ['a', 0]]]);
  assert.deepEqual(run('[path(recurse(.[]?; type == "array"))]', [[1], [2]]), [
    [[], [0], [1]],
  ]);
});

test('the paths of .. lead back to the values of the walk, in the same order', () => {
  const filter = '. as $root | [path(..)] | map(. as $p | $root | getpath($p))';
  assert.deepEqual(run(filter, { a: { b: 1 } }), [[{ a: { b: 1 } }, { b: 1 }, 1]]);
});
