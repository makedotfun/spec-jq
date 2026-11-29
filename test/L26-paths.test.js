// L26-paths: path(f), getpath, paths and paths(f), and path mode for `.`, `|`, `,`, access, slices, iteration,
// calls, `as` and def. Filters that build an array or object (a `[...]` in the text, a getpath argument) ride on
// L08-collections, a parent of this leaf; the error texts of a plain index step are L06-access's own.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { getPath } from '../src/eval/paths.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) =>
  assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('path of access, iteration and slices', () => {
  assert.deepEqual(run('path(.foo[0,1])', null), [['foo', 0], ['foo', 1]]);
  assert.deepEqual(run('path(.)', 42), [[]]);
  assert.deepEqual(run('path(.a.b[2])', { a: { b: [1, 2, 3] } }), [['a', 'b', 2]]);
  assert.deepEqual(run('path(.[])', { x: 1, y: 2 }), [['x'], ['y']]);
  assert.deepEqual(run('path(.[][])', [[1, 2], [3]]), [[0, 0], [0, 1], [1, 0]]);
  // A slice step's path element is a jq object (null prototype), so these two compare as JSON text.
  const asJson = (filter, input) => run(filter, input).map((v) => JSON.parse(JSON.stringify(v)));
  assert.deepEqual(asJson('path(.[1:])', [1, 2, 3]), [[{ start: 1, end: null }]]);
  assert.deepEqual(asJson('path(.[:2])', 'abcd'), [[{ start: null, end: 2 }]]);
  assert.deepEqual(run('path(.[.k])', { k: 'a', a: 9 }), [['a']]);
  assert.deepEqual(run('path(.a, .b)', { a: 1, b: 2 }), [['a'], ['b']]);
});

test('path through calls, defs and bindings', () => {
  assert.deepEqual(run('path(.[] | select(.>3))', [1, 5, 3]), [[1]]);
  assert.deepEqual(run('def f: .a; path(f)', { a: 1 }), [['a']]);
  assert.deepEqual(run('def f(g): path(g); f(.a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(. as $x | $x)', { a: 1 }), [[]]);
  assert.deepEqual(run('path(.a as $x | .b)', { a: 1, b: 2 }), [['b']]);
  assert.deepEqual(run('path(.a | getpath(["b"]))', { a: { b: 2 } }), [['a', 'b']]);
});

test('the invalid-path errors, and optional steps', () => {
  fails('path(1)', null, 'Invalid path expression with result 1');
  fails('.a as $x | path($x)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[])', null, 'Invalid path expression near attempt to iterate through 1');
  fails(
    'path(.a | map(select(.b == 0)))',
    { a: [{ b: 0 }] },
    'Invalid path expression with result [{"b":0}]',
  );
  assert.deepEqual(run('path(.a?)', 1), []);
  assert.deepEqual(run('path(.a | .b?)', { a: 1 }), []);
  assert.deepEqual(run('path(.a[0]?)', { a: 1 }), []);
  assert.deepEqual(run('path(empty)', { a: 1 }), []);
});

test('getpath walks, and its own messages', () => {
  assert.equal(getPath({ a: { b: 7 } }, ['a', 'b']), 7);
  assert.deepEqual(getPath([10, 20, 30], [-1]), 30);
  assert.equal(getPath(null, ['a', 0, {}]), null);
  assert.deepEqual(getPath({ a: 1 }, []), { a: 1 });
  assert.deepEqual(run('getpath(["a",0,"b"])', { a: [{ b: 3 }] }), [3]);
  assert.deepEqual(run('getpath([[20]])', [10, 20]), [[1]]);
  assert.deepEqual(run('getpath([{start:0,end:2}])', 'abcd'), ['ab']);
  fails('getpath("a")', { a: 1 }, 'Path must be specified as an array');
  fails('getpath(["a","b"])', { a: 1 }, 'Cannot index number with string ("b")');
  fails('getpath([true])', null, 'Cannot index null with boolean (true)');
  fails('getpath([["a"]])', null, 'Cannot index null with array (["a"])');
  fails('getpath(["a"])', [1], 'Cannot index array with string ("a")');
  fails('getpath([0])', { a: 1 }, 'Cannot index object with number (0)');
  // The 1.8.2 form parenthesises the key for every key type (jq 1.7 did not); the first of these is the shape
  // L29-update's ex5 (tests/jq.test:1258) turns on.
  fails('getpath(["a",0,"b"])', { a: 0 }, 'Cannot index number with number (0)');
  fails('getpath(["a","b"])', { a: 5 }, 'Cannot index number with string ("b")');
  fails('getpath([0])', 's', 'Cannot index string with number (0)');
  fails('getpath(["a",null])', { a: 0 }, 'Cannot index number with null (null)');
  fails('getpath(["a",{"x":1}])', { a: true }, 'Cannot index boolean with object ({"x":1})');
});

test('getpath refuses a path past 10000 components, before walking', () => {
  const deep = Array(10001).fill(0);
  const tooDeep = (e) => e.name === 'JqError' && e.value === 'Path too deep';
  // The guard precedes the walk: it beats the step error the first component would raise, on any input,
  // and a bad element anywhere in the path (first or last).
  assert.throws(() => getPath([[[1]]], deep), tooDeep);
  assert.throws(() => getPath(5, deep), tooDeep);
  assert.throws(() => getPath(null, deep), tooDeep);
  assert.throws(() => getPath({ a: 1 }, [true, ...Array(10000).fill(0)]), tooDeep);
  assert.throws(() => getPath([[[1]]], [...Array(10000).fill(0), true]), tooDeep);
  assert.throws(() => getPath({ a: 1 }, [{ start: 0, end: 1 }, ...Array(10000).fill(0)]), tooDeep);
  // Exactly 10000 components walks: the step error surfaces instead.
  assert.throws(
    () => getPath([[[1]]], Array(10000).fill(0)),
    (e) => e.name === 'JqError' && e.value === 'Cannot index number with number (0)',
  );
  // Through the builtin, the path carried as data, and in path mode alike.
  fails('.p as $p | .doc | getpath($p)', { p: deep, doc: [[[1]]] }, 'Path too deep');
  fails('.p as $p | .doc | getpath($p)', { p: deep, doc: 5 }, 'Path too deep');
  fails('.p as $p | .doc | path(getpath($p))', { p: deep, doc: [[[1]]] }, 'Path too deep');
});

test('paths and paths(f)', () => {
  assert.deepEqual(run('paths', [1, [[], { a: 2 }]]), [[0], [1], [1, 0], [1, 1], [1, 1, 'a']]);
  assert.deepEqual(run('paths', 5), []);
  assert.deepEqual(run('paths', {}), []);
  assert.deepEqual(run('paths(scalars)', { a: { b: [10, 20] }, c: 5 }), [['a', 'b', 0], ['a', 'b', 1], ['c']]);
  assert.deepEqual(run('paths(1,2)', { a: 1 }), [['a'], ['a']]);
  assert.deepEqual(run('paths(type=="object")', { a: { b: 1 } }), [['a']]);
});
