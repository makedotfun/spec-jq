// L26-paths: path(f), getpath, paths, and path mode for `.`, `|`, `,`, access, slices, iteration, calls, `as`
// and def. Expected outputs and messages were checked against jq (1.7 on this machine; the "Cannot index"
// messages use jq-1.8.2's `(<value>)` form, as L06-access and L40-sort already spell it).

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';
import { getPath, pathsOf } from '../src/eval/paths.js';
import { compile } from '../src/compile.js';
import { Env } from '../src/core/env.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
// The outputs yielded before a case raises, and the error itself.
const partial = (filter, input) => {
  const out = [];
  try {
    for (const value of jq(filter, input)) out.push(value);
  } catch (err) {
    return { out, error: err };
  }
  return { out, error: null };
};

test('path of the basics', () => {
  assert.deepEqual(run('path(.)', 1), [[]]);
  assert.deepEqual(run('path(.a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.a)', null), [['a']]);
  assert.deepEqual(run('path(.a.b)', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path(.a | .a)', { a: { a: 1 } }), [['a', 'a']]);
  assert.deepEqual(run('path(.a, .b)', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(.[0,1])', [10, 20]), [[0], [1]]);
  assert.deepEqual(run('path(.a as $x | .)', { a: 1 }), [[]]);
  assert.deepEqual(run('path(empty)', null), []);
});

test('path of access, slices and iteration', () => {
  assert.deepEqual(run('path(.[0])', [10, 20]), [[0]]);
  assert.deepEqual(run('path(.[-1])', [1, 2, 3]), [[-1]]);
  assert.deepEqual(run('path(.[1.5])', [1, 2, 3]), [[1.5]]);
  assert.deepEqual(run('path(.["a"])', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.[.k])', { k: 'a', a: 5 }), [['a']]);
  assert.deepEqual(run('path(.[0:2])', [1, 2, 3]), [[{ start: 0, end: 2 }]]);
  assert.deepEqual(run('path(.[1:])', [1, 2, 3]), [[{ start: 1, end: null }]]);
  assert.deepEqual(run('path(.[0:1])', 'abc'), [[{ start: 0, end: 1 }]]);
  assert.deepEqual(run('path(.[0:2] | .[0])', [1, 2, 3]), [[{ start: 0, end: 2 }, 0]]);
  assert.deepEqual(run('path(.[])', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(.[])', [1, 2]), [[0], [1]]);
  assert.deepEqual(run('path(.[][])', [[1], [2]]), [[0, 0], [1, 0]]);
});

test('optional access in path mode drops only its own error', () => {
  assert.deepEqual(run('path(.a?)', 1), []);
  assert.deepEqual(run('path(.a?)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.[]?)', 1), []);
  assert.deepEqual(run('path(.[1:2]?)', 1), []);
  assert.deepEqual(run('path(.a | .b?)', { a: 1 }), []);
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[]?)', null, 'Invalid path expression near attempt to iterate through 1');
  fails('path(1 | .[0:1]?)', null, 'Invalid path expression near attempt to access element {"start":0,"end":1} of 1');
});

test('a non-path raises at the end of path(f), after the paths before it', () => {
  fails('path((1,2) | .)', null, 'Invalid path expression with result 1');
  // A literal in path position keeps the path when its value is identical to the input's (DESIGN.md "Where a
  // JavaScript clone parts from jq-1.8.2": this design gives ["a"] and [0] here; jq-1.8.2 raises, and the cases
  // never look).
  assert.deepEqual(run('path(.a | 1)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.[0] | 1)', [1]), [[0]]);
  fails('path(map(.+1))', [1, 2], 'Invalid path expression with result [2,3]');
  fails('path(length)', [1, 2], 'Invalid path expression with result 2');
  const before = partial('path(.a, 1)', { a: 1 });
  assert.deepEqual(before.out, [['a']]);
  assert.equal(before.error.value, 'Invalid path expression with result 1');
  fails('path(.a | .b)', { a: 1 }, 'Cannot index number with string ("b")');
  fails('path(.[null])', { a: 1 }, 'Cannot index object with null (null)');
  fails('path(.[])', 'abc', 'Cannot iterate over string ("abc")');
});

test('getpath, in value mode and in path mode', () => {
  assert.deepEqual(run('getpath(["a"])', { a: 1 }), [1]);
  assert.deepEqual(run('getpath([0])', [10, 20]), [10]);
  assert.deepEqual(run('getpath([{"start":0,"end":1}])', [10, 20]), [[10]]);
  assert.deepEqual(run('getpath(["a"])', { b: 1 }), [null]);
  assert.deepEqual(run('getpath([])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('getpath((["a"], ["b"]))', { a: 1, b: 2 }), [1, 2]);
  fails('getpath("a")', { a: 1 }, 'Path must be specified as an array');
  fails('getpath(["a"])', 1, 'Cannot index number with string ("a")');
  assert.deepEqual(run('path(getpath(["a"]))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(getpath(["a","b"]))', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path(getpath((["a"], ["b"])))', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path((1,2) | getpath([]))', { a: 5 }), [[], []]);
  fails('path(getpath("a"))', { a: 1 }, 'Path must be specified as an array');
  fails('path(getpath(.a))', { a: 1 }, 'Path must be specified as an array');
  fails('path((1,2) | getpath(["a"]))', { a: 5 }, 'Cannot index number with string ("a")');
});

test('paths lists every path but the root, depth-first', () => {
  assert.deepEqual(run('paths', 1), []);
  assert.deepEqual(run('paths', 'abc'), []);
  assert.deepEqual(run('paths', []), []);
  assert.deepEqual(run('paths', [[]]), [[0]]);
  assert.deepEqual(run('paths', { a: [1, 2] }), [['a'], ['a', 0], ['a', 1]]);
  assert.deepEqual(run('paths', { a: { b: 1 } }), [['a'], ['a', 'b']]);
  assert.deepEqual(run('paths', { b: [2, 3], a: 1 }), [['b'], ['b', 0], ['b', 1], ['a']]);
  assert.deepEqual(run('paths', { a: null }), [['a']]);
});

test('paths(f) keeps the paths whose value passes f', () => {
  assert.deepEqual(run('paths(.)', { a: 1 }), [['a']]);
  assert.deepEqual(run('paths(.)', 1), []);
  assert.deepEqual(run('paths(. == 1)', { a: 1, b: 2 }), [['a']]);
  assert.deepEqual(run('paths(. == 3)', [[1, 2], [3]]), [[1, 0]]);
  assert.deepEqual(run('paths((true,true))', { a: 1 }), [['a'], ['a']]);
  assert.deepEqual(run('paths(false)', { a: 1 }), []);
  fails('paths(.[0] == 1)', [1, 2], 'Cannot index number with number (0)');
});

test('path mode through defs and calls', () => {
  assert.deepEqual(run('path(def f: .a; f)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(def f(g): g; f(.a))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(def f($x): .; f(1))', { a: 1 }), [[]]);
  fails('path(def f($x): $x; f(1))', { a: 1 }, 'Invalid path expression with result 1');
  assert.deepEqual(run('path(select(.a))', { a: true }), [[]]);
  assert.deepEqual(run('path(select(.a))', { a: false }), []);
  assert.deepEqual(run('path(arrays)', [1]), [[]]);
  assert.deepEqual(run('path(arrays)', 1), []);
  fails('path(not)', true, 'Invalid path expression with result false');
});

test('as binds values and runs its body on the binder pair', () => {
  assert.deepEqual(run('path(.a as $x | .b)', { a: { b: 1 } }), [['b']]);
  assert.deepEqual(run('path(.a as $x | .b | .c)', { a: { b: { c: 1 } } }), [['b', 'c']]);
  assert.deepEqual(run('path(.a | . as $x | .b)', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path((.a | .) as $x | .b)', { a: { b: 1 } }), [['b']]);
  assert.deepEqual(run('path((.a, .b) as $x | .)', { a: 1, b: 2 }), [[], []]);
  assert.deepEqual(run('path(.[] as $x | .)', [1, 2]), [[], []]);
  assert.deepEqual(run('path((1,2) as $x | .)', null), [[], []]);
  assert.deepEqual(run('path(.a as $x | .)', { a: 1 }), [[]]);
  fails('path(.a as $x | $x)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.[] as $x | $x)', [1, 2], 'Invalid path expression with result 1');
  fails('path(.a as $x | $x | .)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.a as $x | .b as $y | $y)', { a: 1 }, 'Invalid path expression with result null');
  fails('path((1 | .a) as $x | .)', { a: 1 }, 'Cannot index number with string ("a")');
});

test('the shared helpers', () => {
  assert.equal(getPath({ a: { b: 1 } }, ['a', 'b']), 1);
  assert.equal(getPath([10, 20], [1]), 20);
  assert.deepEqual(getPath([10, 20], [{ start: 0, end: 1 }]), [10]);
  assert.equal(getPath({ a: 1 }, ['missing']), null);
  assert.deepEqual([...pathsOf(compile('.a.b'), { a: { b: 1 } }, Env.empty())], [['a', 'b']]);
  assert.throws(
    () => [...pathsOf(compile('(1,2) | .'), null, Env.empty())],
    (e) => e.name === 'JqError' && e.value === 'Invalid path expression with result 1',
  );
  const collected = [];
  let caught = null;
  try {
    for (const p of pathsOf(compile('.a, 1'), { a: 1 }, Env.empty())) collected.push(p);
  } catch (err) {
    caught = err;
  }
  assert.deepEqual(collected, [['a']]);
  assert.equal(caught.value, 'Invalid path expression with result 1');
});
