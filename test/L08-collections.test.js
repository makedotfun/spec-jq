// L08-collections: arrays `[...]` and objects `{...}` with every key form jq takes, and jq's message for a
// key that is not a string.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const failsCompile = (filter, input) => assert.throws(() => run(filter, input), (e) => e.name === 'JqCompileError');

// The outputs before a runtime error, and the error itself. Values are read back through JSON, as the
// checker's canonical text does, so a null-prototype object compares equal to a plain one.
const partial = (filter, input) => {
  const out = [];
  let error = null;
  try {
    for (const value of jq(filter, input)) out.push(value);
  } catch (e) {
    error = e;
  }
  return { out: JSON.parse(JSON.stringify(out)), error };
};

test('arrays collect every output of the body', () => {
  assert.deepEqual(run('[]', null), [[]]);
  assert.deepEqual(run('[1, 2, 3]', null), [[1, 2, 3]]);
  assert.deepEqual(run('[.]', [2]), [[[2]]]);
  assert.deepEqual(run('[[2]]', [3]), [[[2]]]);
  assert.deepEqual(run('[{}]', [2]), [[{}]]);
  assert.deepEqual(run('[.[]]', ['a']), [['a']]);
  assert.deepEqual(run('[(., 1), ((., .[]), (2, 3))]', ['a', 'b']), [[['a', 'b'], 1, ['a', 'b'], 'a', 'b', 2, 3]]);
  assert.deepEqual(run('[([5, 5][]), ., .[]]', [1, 2, 3]), [[5, 5, [1, 2, 3], 1, 2, 3]]);
  assert.deepEqual(run('[1, 2, 3]', [5, 6]), [[1, 2, 3]]);
  assert.deepEqual(run('1 as $x | 2 as $y | [$x, $y, $x]', null), [[1, 2, 1]]);
  assert.deepEqual(run('[1, 2, 3][] as $x | [[4, 5, 6, 7][$x]]', null), [[5], [6], [7]]);
  assert.deepEqual(run('1 as $x | [$x, $x, $x as $x | $x]', null), [[1, 1, 1]]);
  assert.deepEqual(run('[1, 2, 3] | [.[] | . + 1]', null), [[2, 3, 4]]);
});

test('arrays pass on an empty body and stop at an error', () => {
  assert.deepEqual(run('[empty]', null), [[]]);
  fails('[error]', null, null);
  fails('[1, error]', null, null);
  assert.throws(() => run('[1,]', null), (e) => e.name === 'JqCompileError');
});

test('objects take every key form', () => {
  assert.deepEqual(run('{}', null), [{}]);
  assert.deepEqual(run('{a: 1, b: 2}', null), [{ a: 1, b: 2 }]);
  assert.deepEqual(run('{a: 1, "b c": 2}', null), [{ a: 1, 'b c': 2 }]);
  assert.deepEqual(run('{"a": 1}', null), [{ a: 1 }]);
  assert.deepEqual(run('{if: 1}', null), [{ if: 1 }]);
  assert.deepEqual(run('{then: 1}', null), [{ then: 1 }]);
  assert.deepEqual(run('{a_b: 1, a1: 2, _a: 3}', null), [{ a_b: 1, a1: 2, _a: 3 }]);
  assert.deepEqual(run('{a: 1,}', null), [{ a: 1 }]);
  assert.deepEqual(run('{"a": 1,}', null), [{ a: 1 }]);
  assert.deepEqual(run('{a: {b: {c: 1}}}', null), [{ a: { b: { c: 1 } } }]);
  assert.deepEqual(run('{a: [1, 2, 3]}', null), [{ a: [1, 2, 3] }]);
  assert.deepEqual(run('{a: .}', { a: 9 }), [{ a: { a: 9 } }]);
  assert.deepEqual(run('{a: .b, c: .d}', { b: 1, d: 2 }), [{ a: 1, c: 2 }]);
});

test('shorthands read the field, the string and the variable', () => {
  assert.deepEqual(run('{a}', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('{a, b}', { a: 1, b: 2 }), [{ a: 1, b: 2 }]);
  assert.deepEqual(run('{"a"}', { a: 5 }), [{ a: 5 }]);
  assert.deepEqual(run('{"a", b}', { a: 1, b: 2 }), [{ a: 1, b: 2 }]);
  assert.deepEqual(run('1 as $a | {$a}', null), [{ a: 1 }]);
  assert.deepEqual(run('1 as $a | 2 as $b | {$a, $b}', null), [{ a: 1, b: 2 }]);
  fails('{"a"}', 5, 'Cannot index number with string ("a")');
  assert.deepEqual(run('{"a"}', null), [{ a: null }]);
});

test('a shorthand reads its key once', () => {
  assert.deepEqual(run('{"\\(1, 2)"}', { 1: 'a', 2: 'b' }), [{ 1: 'a' }, { 2: 'b' }]);
  assert.deepEqual(run('{"\\(.a)"}', { x: 5, a: 'x' }), [{ x: 5 }]);
});

test('computed keys, and the message for a key that is not a string', () => {
  assert.deepEqual(run('{(.a): 1}', { a: 'x' }), [{ x: 1 }]);
  assert.deepEqual(run('{(.a): (.b)}', { a: 'k', b: 7 }), [{ k: 7 }]);
  assert.deepEqual(run('{(.a, .b): 1}', { a: 'x', b: 'y' }), [{ x: 1 }, { y: 1 }]);
  assert.deepEqual(run('{("a" + "b"): 1}', null), [{ ab: 1 }]);
  assert.deepEqual(run('{"\\(.a)": 1}', { a: 'x' }), [{ x: 1 }]);
  assert.deepEqual(run('{"\\(1, 2)": 3}', null), [{ 1: 3 }, { 2: 3 }]);
  fails('{(.a): 1}', { a: 1 }, 'Cannot use number (1) as object key');
  fails('{(-1): 2}', null, 'Cannot use number (-1) as object key');
  fails('{(1, 2): 3}', null, 'Cannot use number (1) as object key');
  fails('1 as $a | {$a: 2}', null, 'Cannot use number (1) as object key');
  fails('1 as $a | {($a): 2}', null, 'Cannot use number (1) as object key');
});

test('a constant key that is not a string does not compile', () => {
  failsCompile('{(1): 2}', null);
  failsCompile('{(1 + 1): 2}', null);
  failsCompile('{(null): 1}', null);
  failsCompile('{(true): 1}', null);
  failsCompile('{([]): 1}', null);
  failsCompile('{({}): 1}', null);
  failsCompile('{([1, 2]): 3}', null);
  failsCompile('{(. | 1): 2}', null);
  failsCompile('{(1 | .): 2}', null);
  failsCompile('{(1): 2}', null);
  assert.deepEqual(run('{("a"): 1}', null), [{ a: 1 }]);
  assert.deepEqual(run('{("a" + "b"): 1}', null), [{ ab: 1 }]);
});

test('objects multiply out their entries, the first outermost', () => {
  assert.deepEqual(run('{a: (1, 2), b: (10, 20)}', null), [
    { a: 1, b: 10 }, { a: 1, b: 20 }, { a: 2, b: 10 }, { a: 2, b: 20 },
  ]);
  assert.deepEqual(run('{a: (1, 2), b: (3, 4), c: (5, 6)}', null), [
    { a: 1, b: 3, c: 5 }, { a: 1, b: 3, c: 6 }, { a: 1, b: 4, c: 5 }, { a: 1, b: 4, c: 6 },
    { a: 2, b: 3, c: 5 }, { a: 2, b: 3, c: 6 }, { a: 2, b: 4, c: 5 }, { a: 2, b: 4, c: 6 },
  ]);
  assert.deepEqual(run('{(.a, .b): (1, 2)}', { a: 'x', b: 'y' }), [
    { x: 1 }, { x: 2 }, { y: 1 }, { y: 2 },
  ]);
  assert.deepEqual(run('{a: (1, 2)}', null), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(run('{a: .[]}', [1, 2]), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(run('{a: "x\\(1, 2)y"}', null), [{ a: 'x1y' }, { a: 'x2y' }]);
});

test('a later key replaces an earlier one in place', () => {
  assert.deepEqual(run('{a: 1, a: 2}', null), [{ a: 2 }]);
  assert.deepEqual(run('{a: (1, 2), a: 3}', null), [{ a: 3 }, { a: 3 }]);
  assert.deepEqual(run('{a: 3, a: (1, 2)}', null), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(run('{a: (1, 2), a: (3, 4)}', null), [{ a: 3 }, { a: 4 }, { a: 3 }, { a: 4 }]);
  assert.deepEqual(run('{"a": 1, "a": 2}', null), [{ a: 2 }]);
});

test('a value is a Term with `|` between Terms', () => {
  assert.deepEqual(run('{a: 1 | 2}', null), [{ a: 2 }]);
  assert.deepEqual(run('{a: 1 | 2, b: 3}', null), [{ a: 2, b: 3 }]);
  assert.deepEqual(run('{a: 1 | 2 | 3}', null), [{ a: 3 }]);
  assert.deepEqual(run('{a: .[] | .}', [1, 2]), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(run('{a: 1, b: 2 | 3}', null), [{ a: 1, b: 3 }]);
  assert.deepEqual(run('{a: (1 + 2)}', null), [{ a: 3 }]);
  failsCompile('{a: 1 + 2}', null);
  failsCompile('{a: . + 1}', 5);
  failsCompile('{a: 1 == 1}', null);
  failsCompile('{a: 1 as $x | $x}', null);
  failsCompile('{a: if true then 1 else 2 end}', null);
  failsCompile('{a: try 1 catch 2}', null);
  failsCompile('{a: reduce .[] as $x (0; . + $x)}', [1, 2]);
  failsCompile('{.a: 1}', { a: 'x' });
  failsCompile('{(1): 2}', null);
  failsCompile('{[1, 2]: 3}', null);
  failsCompile('{a: 1, 2}', null);
  failsCompile('{( .a )}', { a: 'x' });
});

test('an empty value gives no object, and an error stops after the outputs before it', () => {
  assert.deepEqual(run('{a: empty}', null), []);
  fails('{a: error}', null, null);
  const got = partial('{a: (1, error)}', null);
  assert.deepEqual(got.out, [{ a: 1 }]);
  assert.equal(got.error.name, 'JqError');
  assert.equal(got.error.value, null);
  fails('{a: 1, b: error}', null, null);
  const two = partial('{a: 1, b: (1, error)}', null);
  assert.deepEqual(two.out, [{ a: 1, b: 1 }]);
  assert.equal(two.error.name, 'JqError');
  assert.equal(two.error.value, null);
});
