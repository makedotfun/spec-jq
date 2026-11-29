// L26-paths: path(f), getpath, paths and paths(f), and path mode for `.`, `|`, `,`, access, slices, iteration,
// calls, `as` and def — against jq 1.8.2's outputs and messages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/compile.js';
import { Env } from '../src/core/env.js';
import { evaluatePaths } from '../src/core/eval.js';
import { jq } from '../src/index.js';
import { getPath, pathsOf } from '../src/eval/paths.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('path of the basics', () => {
  assert.deepEqual(run('path(.)', 42), [[]]);
  assert.deepEqual(run('path(.a)', {}), [['a']]);
  assert.deepEqual(run('path(.a.b.c)', { a: { b: { c: 3 } } }), [['a', 'b', 'c']]);
  assert.deepEqual(run('path(.a.b)', {}), [['a', 'b']]);
  assert.deepEqual(run('path(.a, .b)', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(.a | .b)', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path(.a[0])', { a: [5] }), [['a', 0]]);
  assert.deepEqual(run('path(.a[-1])', { a: [1, 2] }), [['a', -1]]);
  assert.deepEqual(run('path(.a[.b])', { a: { x: 1 }, b: 'x' }), [['a', 'x']]);
  assert.deepEqual(run('path(.foo[0,1])', null), [['foo', 0], ['foo', 1]]);
  assert.deepEqual(run('path(.a[path(.b)[0]])', { a: { b: 0 } }), [['a', 'b']]);
});

test('path of iteration and slices', () => {
  assert.deepEqual(run('path(.[])', [1, 2]), [[0], [1]]);
  assert.deepEqual(run('path(.[])', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.a[])', { a: [1, 2] }), [['a', 0], ['a', 1]]);
  assert.deepEqual(run('path(.[1:2])', 'abcdef'), [[{ start: 1, end: 2 }]]);
  assert.deepEqual(run('path(.[1:])', 'abcdef'), [[{ start: 1, end: null }]]);
  assert.deepEqual(run('path(.[:-1])', 'abcdef'), [[{ start: null, end: -1 }]]);
  assert.deepEqual(run('path(.[1.5:2.5])', 'abcdef'), [[{ start: 1.5, end: 2.5 }]]);
  assert.deepEqual(run('path(.[{"start":1,"end":2}])', [1, 2, 3]), [[{ start: 1, end: 2 }]]);
});

test('a non-path raises the invalid-path errors', () => {
  fails('path(1)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.a | map(select(.b == 0)))', { a: [{ b: 0 }] }, 'Invalid path expression with result [{"b":0}]');
  fails('path(.a | keys)', { a: { b: 1 } }, 'Invalid path expression with result ["b"]');
  fails('path(1 | .a)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[0:1])', null, 'Invalid path expression near attempt to access element {"start":0,"end":1} of 1');
  fails('path(1 | .[])', null, 'Invalid path expression near attempt to iterate through 1');
  fails('path(.a | map(select(.b == 0)) | .[0])', { a: [{ b: 0 }] },
    'Invalid path expression near attempt to access element 0 of [{"b":0}]');
  fails('path(.a | map(select(.b == 0)) | .[])', { a: [{ b: 0 }] },
    'Invalid path expression near attempt to iterate through [{"b":0}]');
});

test('a value error still propagates, and the optional form drops only its own', () => {
  fails('path(.a[])', { a: 1 }, 'Cannot iterate over number (1)');
  fails('path(.a | .b)', { a: 1 }, 'Cannot index number with string ("b")');
  fails('path(.[0:1])', 1, 'Cannot index number with object ({"start":0,"end":1})');
  assert.deepEqual(run('path(.a?)', 1), []);
  assert.deepEqual(run('path(.[]?)', 1), []);
  assert.deepEqual(run('path(.[0:1]?)', 1), []);
  assert.deepEqual(run('path(.a[0]?)', { a: [9] }), [['a', 0]]);
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
});

test('path mode through def, calls and as', () => {
  assert.deepEqual(run('path(def f: .a; f)', { a: 5 }), [['a']]);
  assert.deepEqual(run('path(def f(g): g; f(.a))', { a: 1 }), [['a']]);
  fails('path(def f(g): g | .b; f(.a))', { a: 1 }, 'Cannot index number with string ("b")');
  fails('path(def f($x): $x; f(.a))', { a: 5 }, 'Invalid path expression with result 5');
  fails('path(def f($x): $x.b; f(.a))', { a: { b: 1 } },
    'Invalid path expression near attempt to access element "b" of {"b":1}');
  assert.deepEqual(run('path(.a as $x | .b)', { a: 5, b: 6 }), [['b']]);
  assert.deepEqual(run('path(. as $x | $x)', { a: 1 }), [[]]);
  fails('path(.a as $x | $x)', { a: 5 }, 'Invalid path expression with result 5');
  fails('path(.a as $x | $x.b)', { a: { b: 1 } },
    'Invalid path expression near attempt to access element "b" of {"b":1}');
  fails('path((1|.a) as $x | .)', { a: 5, b: 6 }, 'Cannot index number with string ("a")');
  assert.deepEqual(run('path(.[] | select(.>3))', [1, 5, 3]), [[1]]);
});

test('getpath', () => {
  assert.deepEqual(run('getpath(["a"])', { a: 1 }), [1]);
  assert.deepEqual(run('getpath([])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('getpath(["a","b"])', {}), [null]);
  assert.deepEqual(run('getpath([0])', [9, 8]), [9]);
  assert.deepEqual(run('getpath([1.5])', [1, 2]), [2]);
  assert.deepEqual(run('getpath(["a", {"start":0,"end":2}])', { a: [1, 2, 3] }), [[1, 2]]);
  fails('getpath("a")', { a: 1 }, 'Path must be specified as an array');
  fails('getpath(["a","b"])', { a: 1 }, 'Cannot index number with string ("b")');
  fails('getpath([0])', { a: 1 }, 'Cannot index object with number (0)');
  assert.equal(getPath({ a: { b: 2 } }, ['a', 'b']), 2);
  assert.equal(getPath({}, ['a', 'b']), null);
  assert.throws(() => getPath({ a: 1 }, 'a'), (e) => e.value === 'Path must be specified as an array');
});

test('getpath in path mode takes the input path plus its argument', () => {
  assert.deepEqual(run('path(getpath(["a"]))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(getpath([]))', { a: 1 }), [[]]);
  assert.deepEqual(run('path(.a | getpath([]))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.a | getpath(["b"]))', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path(getpath([{"start":0,"end":1}]))', [1, 2]), [[{ start: 0, end: 1 }]]);
  fails('path(1 | getpath([]))', null, 'Invalid path expression with result 1');
  fails('path(1 | getpath("a"))', null, 'Path must be specified as an array');
  fails('path(.a | getpath(["x"]))', { a: 1 }, 'Cannot index number with string ("x")');
});

test('paths and paths(f)', () => {
  assert.deepEqual(run('paths', { a: 1 }), [['a']]);
  assert.deepEqual(run('paths', 1), []);
  assert.deepEqual(run('paths', null), []);
  assert.deepEqual(run('paths', 'abc'), []);
  assert.deepEqual(run('paths', []), []);
  assert.deepEqual(run('paths', {}), []);
  assert.deepEqual(run('paths', { a: { b: 1 } }), [['a'], ['a', 'b']]);
  assert.deepEqual(run('paths', [1, [2]]), [[0], [1], [1, 0]]);
  assert.deepEqual(run('paths', { a: null }), [['a']]);
  assert.deepEqual(run('[paths]', [1, [[], { a: 2 }]]), [[[0], [1], [1, 0], [1, 1], [1, 1, 'a']]]);
  assert.deepEqual(run('paths(.==1)', { a: 1 }), [['a']]);
  assert.deepEqual(run('paths(.)', { a: 1 }), [['a']]);
  assert.deepEqual(run('paths(.)', 1), []);
  assert.deepEqual(run('paths(true)', { a: 1 }), [['a']]);
  assert.deepEqual(run('paths(false)', { a: 1 }), []);
  assert.deepEqual(run('paths(.==2)', [1, 2]), [[1]]);
  assert.deepEqual(run('paths(1,2)', { a: 1 }), [['a'], ['a']]);
  assert.deepEqual(run('paths(.=={"a":1})', { a: 1 }), []);
  assert.throws(() => run('paths(error)', { a: 1 }),
    (e) => e.name === 'JqError' && e.value !== null && e.value.a === 1);
  fails('path(paths)', { a: 1 }, 'Invalid path expression with result ["a"]');
});

test('pathsOf runs a node in path mode and collects its paths', () => {
  const node = compile('.a.b');
  assert.throws(() => pathsOf(compile('1'), { a: 1 }, Env.empty()),
    (e) => e.value === 'Invalid path expression with result 1');
  assert.deepEqual(pathsOf(node, { a: { b: 2 } }, Env.empty()), [['a', 'b']]);
  assert.deepEqual(pathsOf(compile('.'), { a: 1 }, Env.empty()), [[]]);
});

test('evaluatePaths keeps the identity rule for kinds without a path evaluator', () => {
  const pairs = [...evaluatePaths(compile('select(.a)'), { path: [], value: { a: 1 } }, Env.empty())];
  assert.deepEqual(pairs, [{ path: [], value: { a: 1 } }]);
  const dropped = [...evaluatePaths(compile('keys'), { path: ['a'], value: { b: 1 } }, Env.empty())];
  assert.deepEqual(dropped, [{ path: null, value: ['b'] }]);
});
