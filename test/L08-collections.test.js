// L08-collections: `[...]` and `{...}` with every key form, and jq's messages letter for letter.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const asJson = (filter, input) => JSON.stringify(run(filter, input));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const noCompile = (filter) => assert.throws(() => run(filter, null), (e) => e.name === 'JqCompileError');
const collect = (filter, input) => {
  const out = [];
  try {
    for (const value of jq(filter, input)) out.push(value);
    return { out };
  } catch (e) {
    return { out, error: e };
  }
};

test('arrays gather every output of the body', () => {
  assert.deepEqual(run('[.]', [2]), [[[2]]]);
  assert.deepEqual(run('[[2]]', [3]), [[[2]]]);
  assert.equal(asJson('[{}]', [2]), '[[{}]]');
  assert.deepEqual(run('[.[]]', ['a']), [['a']]);
  assert.deepEqual(run('[(.,1),((.,.[]),(2,3))]', ['a', 'b']), [[['a', 'b'], 1, ['a', 'b'], 'a', 'b', 2, 3]]);
  assert.deepEqual(run('[([5,5][]),.,.[]]', [1, 2, 3]), [[5, 5, [1, 2, 3], 1, 2, 3]]);
  assert.deepEqual(run('[]', null), [[]]);
  assert.deepEqual(run('[1,2,3]', [5, 6]), [[1, 2, 3]]);
  assert.deepEqual(run('[1 | 2]', null), [[2]]);
  assert.deepEqual(run('[(1,2),(3,4)]', null), [[1, 2, 3, 4]]);
  assert.deepEqual(run('[[]]', null), [[[]]]);
  assert.deepEqual(run('[1,2,3][] as $x | [[4,5,6,7][$x]]', null), [[5], [6], [7]]);
  assert.deepEqual(run('1 as $x | 2 as $y | [$x,$y,$x]', null), [[1, 2, 1]]);
  assert.deepEqual(run('1 as $x | [$x,$x,$x as $x | $x]', null), [[1, 1, 1]]);
});

test('objects take every key form', () => {
  assert.equal(asJson('{}', null), '[{}]');
  assert.equal(asJson('{a: 1, b: 2}', null), '[{"a":1,"b":2}]');
  assert.equal(asJson('{a: 1 | 2}', null), '[{"a":2}]');
  assert.equal(asJson('{a: 1, b: 2 | 3}', null), '[{"a":1,"b":3}]');
  assert.equal(asJson('{"nama lengkap": .nama}', { nama: 'Ratna' }), '[{"nama lengkap":"Ratna"}]');
  assert.equal(asJson('{(.kunci): .nilai}', { kunci: 'kota', nilai: 'Bandung' }), '[{"kota":"Bandung"}]');
  assert.equal(asJson('{"a\\(1)b": 2}', null), '[{"a1b":2}]');
  assert.equal(asJson('{"\\(.k)": 1}', { k: 'a' }), '[{"a":1}]');
  assert.equal(asJson('{a: .a, b}', { a: 1 }), '[{"a":1,"b":null}]');
  assert.equal(asJson('{a: 1, a: 2}', null), '[{"a":2}]');
  assert.equal(asJson('{"a": 1, "a": 2}', null), '[{"a":2}]');
  assert.equal(asJson('{"b":1,"a":2,"b":3}', null), '[{"b":3,"a":2}]');
  assert.equal(asJson('{a: 1,}', null), '[{"a":1}]');
  assert.equal(asJson('{a: 1, b: 2,}', null), '[{"a":1,"b":2}]');
  assert.equal(asJson('{if: 1}', null), '[{"if":1}]');
  assert.equal(asJson('{true: 1}', null), '[{"true":1}]');
  assert.equal(asJson('{a::b: 1}', null), '[{"a::b":1}]');
  assert.equal(asJson('1 as $a | {$a}', null), '[{"a":1}]');
  assert.equal(asJson('1 as $a | {$a, b}', null), '[{"a":1,"b":null}]');
  assert.equal(asJson('"k" as $a | {$a: 2}', null), '[{"k":2}]');
  assert.equal(asJson('{("1"): (.x, .y)}', { x: 1, y: 2 }), '[{"1":1},{"1":2}]');
});

test('shorthands read the field of the same name', () => {
  assert.equal(asJson('{a}', { a: [1, 2] }), '[{"a":[1,2]}]');
  assert.equal(asJson('{"a"}', { a: 5 }), '[{"a":5}]');
  assert.equal(asJson('{"a b"}', { 'a b': 7 }), '[{"a b":7}]');
  assert.equal(asJson('{"\\(.k)"}', { k: 'a', a: 9 }), '[{"a":9}]');
  assert.equal(asJson('{if}', { if: 3 }), '[{"if":3}]');
  assert.equal(asJson('{a::b}', { 'a::b': 4 }), '[{"a::b":4}]');
  assert.equal(asJson('{a, a: 2}', null), '[{"a":2}]');
  assert.equal(asJson('{a: 1, a}', null), '[{"a":null}]');
});

test('entries multiply out in jq order', () => {
  assert.equal(asJson('{("a","b"): (1,2)}', null), '[{"a":1},{"a":2},{"b":1},{"b":2}]');
  assert.equal(asJson('{a: (1,2), b: (3,4)}', null), '[{"a":1,"b":3},{"a":1,"b":4},{"a":2,"b":3},{"a":2,"b":4}]');
  assert.equal(
    asJson('{("a","b"): 1, ("c","d"): 2}', null),
    '[{"a":1,"c":2},{"a":1,"d":2},{"b":1,"c":2},{"b":1,"d":2}]',
  );
  assert.equal(asJson('{(.a, .b): (.x, .y)}', { a: 'x', b: 'y', x: 1, y: 2 }), '[{"x":1},{"x":2},{"y":1},{"y":2}]');
  assert.equal(asJson('{a: (1,2)}', null), '[{"a":1},{"a":2}]');
});

test('a non-string key raises jq message, after the outputs before it', () => {
  fails('{(.a): 1}', { a: 1 }, 'Cannot use number (1) as object key');
  fails('{(.a): 1}', { a: null }, 'Cannot use null (null) as object key');
  fails('{(.a): 1}', { a: [1, 2] }, 'Cannot use array ([1,2]) as object key');
  fails('{(.a): 1}', { a: {} }, 'Cannot use object ({}) as object key');
  fails('{(.a): 1}', { a: true }, 'Cannot use boolean (true) as object key');
  fails('{(1, 2): 3}', null, 'Cannot use number (1) as object key');
  fails('{(-1): 2}', null, 'Cannot use number (-1) as object key');
  // `{(-0): 1}` is left out: it needs L09's negate to keep -0, and the landed L09 returns +0 for it
  // (a bug in a landed parent, out of this leaf's scope; see docs/leaves/L08-collections.md).
  fails('{(.a): 1}', { a: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] }, 'Cannot use array ([0,1,2,3,4,5,6,7,8,9,10,1...]) as object key');
  fails('{("a" + 1): 1}', null, 'string ("a") and number (1) cannot be added');
  fails('1 as $a | {$a: 2}', null, 'Cannot use number (1) as object key');
  const partial = collect('{("a",1): 2}', null);
  assert.equal(JSON.stringify(partial.out), '[{"a":2}]');
  assert.equal(partial.error.value, 'Cannot use number (1) as object key');
  const cut = collect('{("a","b"): 1, ("c", 2): 3}', null);
  assert.equal(JSON.stringify(cut.out), '[{"a":1,"c":3}]');
  assert.equal(cut.error.value, 'Cannot use number (2) as object key');
});

test('a constant key that is not a string does not compile', () => {
  noCompile('{(1): 2}');
  noCompile('{(1+1): 2}');
  noCompile('{(null): 1}');
  noCompile('{(true): 1}');
  noCompile('{([]): 1}');
  noCompile('{({}): 1}');
  noCompile('{([1, 2]): 3}');
  noCompile('{({a: 1}): 2}');
  noCompile('{(1 < 2): 3}');
  // `{(2 * 3): 1}` and the `/` and `%` folds are left out: `*`, `/`, `%` are L10-multiplicative, not landed
  // in this tree, so their operator is still a stub and no such case can pass here (see the leaf note).
  noCompile('{(1 | .): 2}');
  noCompile('{(. | 1): 2}');
  noCompile('{(1 | . | .): 2}');
  noCompile('{[1]: 2}');
  noCompile('{{a: 1}: 2}');
  noCompile('{(1)}');
  noCompile('{1: 2}');
  noCompile('{.a: 1}');
  noCompile('{."a": 1}');
  noCompile('{@text: 1}');
  noCompile('{$a}');
  noCompile('{a: 1 as $x | $x}');
  noCompile('{a: def f: 1; f}');
  noCompile('{a: 1 b: 2}');
  noCompile('{,}');
  noCompile('{a: 1,, b: 2}');
  noCompile('[1,2,]');
  noCompile('. as $foo | [$foo, $bar]');
});

test('constant keys that fold to strings, and keys that do not fold, still run', () => {
  assert.equal(asJson('{("a" + "b"): 1}', null), '[{"ab":1}]');
  assert.equal(asJson('{("a" | "b"): 1}', null), '[{"b":1}]');
  // `{("a" * 2): 1}` is left out: `*` is L10-multiplicative, not landed in this tree.
  assert.equal(asJson('{("a", "b"): 1}', null), '[{"a":1},{"b":1}]');
  fails('{(1 | 2): 3}', null, 'Cannot use number (2) as object key');
  fails('{(1 | . | 1): 2}', null, 'Cannot use number (1) as object key');
  fails('{([1, (2, 3)]): 3}', null, 'Cannot use array ([1,2,3]) as object key');
  fails('{({a: (1,2)}): 1}', null, 'Cannot use object ({"a":1}) as object key');
});

test('inputs are left alone', () => {
  const input = { a: [1, 2], b: { c: 3 } };
  assert.equal(asJson('[., .a, {b: .b}]', input), '[[{"a":[1,2],"b":{"c":3}},[1,2],{"b":{"c":3}}]]');
  assert.deepEqual(input, { a: [1, 2], b: { c: 3 } });
});
