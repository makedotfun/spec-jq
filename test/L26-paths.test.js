// L26-paths: path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`, `,`, access, slices, iteration,
// calls, `as` and def, against jq 1.8.2's own answers in examples/L26-paths.json and the jq 1.8.2 binary. Two
// answers here follow this design, not jq-1.8.2 (DESIGN.md "Out of scope"): a value identical to the input's keeps
// the input's path (`path(.a | 1)` gives [["a"]], `1 | path(1)` gives [[]]), and a destructuring pattern never
// moves the path (`. as $d | path([] | $d | .a)` raises). Array and object patterns themselves are L24's, not yet
// landed, so no test here uses one.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => {
  if (e.name !== 'JqError') return false;
  try {
    assert.deepEqual(e.value, value);
    return true;
  } catch {
    return false;
  }
});

test('path of the basics and access', () => {
  assert.deepEqual(run('path(.)', 42), [[]]);
  assert.deepEqual(run('path(.a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.a.b)', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path(.a[0])', {}), [['a', 0]]);
  assert.deepEqual(run('path(.foo[0,1])', null), [['foo', 0], ['foo', 1]]);
  assert.deepEqual(run('path(.a, .b)', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(.a | .b, .c)', { a: { b: 1, c: 2 } }), [['a', 'b'], ['a', 'c']]);
  assert.deepEqual(run('path(.a | .b)', { a: null }), [['a', 'b']]);
  assert.deepEqual(run('path(.a[0,1] | .b)', { a: [{ b: 1 }, { b: 2 }] }), [['a', 0, 'b'], ['a', 1, 'b']]);
});

test('path of iteration and select', () => {
  assert.deepEqual(run('path(.[] | select(.>3))', [1, 5, 3]), [[1]]);
  assert.deepEqual(run('path(.[])', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(.[] | .a)', [{ a: 1 }, { a: 2 }]), [[0, 'a'], [1, 'a']]);
  assert.deepEqual(run('path(.a | .[] | .b)', { a: [{ b: 1 }, { b: 2 }] }), [['a', 0, 'b'], ['a', 1, 'b']]);
  assert.deepEqual(run('path(.a | select(.b))', { a: { b: 1 } }), [['a']]);
});

test('path of slices', () => {
  assert.deepEqual(run('path(.a[1:3])', { a: [0, 1, 2, 3, 4] }), [['a', { start: 1, end: 3 }]]);
  assert.deepEqual(run('path(.[1:])', [0, 1, 2]), [[{ start: 1, end: null }]]);
  assert.deepEqual(run('path(.[:2])', [0, 1, 2]), [[{ start: null, end: 2 }]]);
  assert.deepEqual(run('path(.a[1:3] | .[0])', { a: [0, 1, 2, 3, 4] }), [['a', { start: 1, end: 3 }, 0]]);
  assert.deepEqual(run('path(.a[1.5:2.5])', { a: [0, 1, 2, 3, 4] }), [['a', { start: 1.5, end: 2.5 }]]);
  assert.deepEqual(run('path(.a | .[0:1])', { a: 'hello' }), [['a', { start: 0, end: 1 }]]);
  assert.deepEqual(run('path(.a[-1])', { a: [0, 1, 2] }), [['a', -1]]);
});

test('path of calls, defs and as', () => {
  assert.deepEqual(run('path(def f: .a; f)', { a: 1 }), [['a']]);
  assert.deepEqual(run('def f(g): g | .a; path(f(.b))', { b: { a: 1 } }), [['b', 'a']]);
  assert.deepEqual(run('path(.a[path(.b)[0]])', { a: { b: 0 } }), [['a', 'b']]);
  assert.deepEqual(run('path(. as $x | .a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(1 as $x | .a)', null), [['a']]);
  assert.deepEqual(run('path(.[] as $x | .)', [1, 2]), [[], []]);
  assert.deepEqual(run('path(.a | . as $x | $x)', { a: 5 }), [['a']]);
  fails('def f($x): $x; path(f(.a))', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.a as $x | $x | .b)', { a: { b: 1 } }, 'Invalid path expression near attempt to access element "b" of {"b":1}');
});

test('a non-path at the end of path(f) raises', () => {
  assert.deepEqual(run('try path(.a | map(select(.b == 0))) catch .', { a: [{ b: 0 }] }), ['Invalid path expression with result [{"b":0}]']);
  fails('path(.a | length)', { a: [1, 2] }, 'Invalid path expression with result 2');
  fails('path([.a])', { a: 1 }, 'Invalid path expression with result [1]');
  fails('path(.a | .b)', { a: [1] }, 'Cannot index array with string ("b")');
  assert.deepEqual(run('path(empty)', null), []);
});

test('a non-path at an index or an iteration raises', () => {
  assert.deepEqual(run('try path(.a | map(select(.b == 0)) | .[0]) catch .', { a: [{ b: 0 }] }), ['Invalid path expression near attempt to access element 0 of [{"b":0}]']);
  assert.deepEqual(run('try path(.a | map(select(.b == 0)) | .c) catch .', { a: [{ b: 0 }] }), ['Invalid path expression near attempt to access element "c" of [{"b":0}]']);
  assert.deepEqual(run('try path(.a | map(select(.b == 0)) | .[]) catch .', { a: [{ b: 0 }] }), ['Invalid path expression near attempt to iterate through [{"b":0}]']);
  fails('path(.a)', 1, 'Cannot index number with string ("a")');
  fails('path(.[])', 1, 'Cannot iterate over number (1)');
  fails('path((1,2) | .[]?)', null, 'Invalid path expression near attempt to iterate through 1');
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
});

test('an optional step drops only its own error', () => {
  assert.deepEqual(run('path(.a?)', 1), []);
  assert.deepEqual(run('path(.[]?)', 1), []);
  assert.deepEqual(run('path(.a | .b?)', { a: 1 }), []);
  assert.deepEqual(run('path(.a | .[]?)', { a: [1] }), [['a', 0]]);
  assert.deepEqual(run('path(.a[0]?)', { a: 1 }), []);
  assert.deepEqual(run('path(.a[1:3]?)', { a: 1 }), []);
  assert.deepEqual(run('path(.[0:1]?)', 1), []);
  assert.deepEqual(run('path(.a?)', { a: 1 }), [['a']]);
});

test('errors of keys and arguments propagate', () => {
  fails('path(.[error])', { a: 1 }, { a: 1 });
  fails('path((1,2) | .[error])', null, 1);
  fails('path((1 | .a) as $x | .)', null, 'Cannot index number with string ("a")');
  fails('def f($x): $x; path(f(1 | .a))', null, 'Cannot index number with string ("a")');
  fails('def f(g): g; path(f(1 | .a))', null, 'Invalid path expression near attempt to access element "a" of 1');
});

test('getpath in value mode', () => {
  assert.deepEqual(run('getpath(["a"])', { a: 1 }), [1]);
  assert.deepEqual(run('getpath(["a","b"])', { a: { b: 5 } }), [5]);
  assert.deepEqual(run('getpath([])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('getpath(["a","b"])', { a: {} }), [null]);
  assert.deepEqual(run('getpath([0])', [10, 20]), [10]);
  assert.deepEqual(run('getpath([-1])', [10, 20, 30]), [30]);
  assert.deepEqual(run('getpath([1.5])', [10, 20, 30]), [20]);
  assert.deepEqual(run('getpath([{"start":0,"end":1}])', [1, 2, 3]), [[1]]);
  assert.deepEqual(run('getpath(["a",0,"b"])', { a: [{ b: 5 }] }), [5]);
  fails('getpath("a")', { a: 1 }, 'Path must be specified as an array');
  fails('getpath(["a"])', 1, 'Cannot index number with string ("a")');
  fails('getpath([0])', { a: 1 }, 'Cannot index object with number (0)');
  fails('getpath([null])', { a: 1 }, 'Cannot index object with null (null)');
  fails('getpath([{}])', [1, 2], 'Array/string slice indices must be integers');
});

test('getpath in path mode', () => {
  assert.deepEqual(run('path(getpath(["a"]))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(getpath(["a","b"]))', { a: { b: 5 } }), [['a', 'b']]);
  assert.deepEqual(run('path(getpath([]))', { a: 1 }), [[]]);
  assert.deepEqual(run('path(.a | getpath(["b"]))', { a: { b: 1 } }), [['a', 'b']]);
  assert.deepEqual(run('path(getpath(.a))', { a: ['x'], x: 1 }), [['x']]);
  assert.deepEqual(run('path(getpath((["a"],["b"])))', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(getpath(["a", {"start":0,"end":1}]))', { a: [1, 2, 3] }), [['a', { start: 0, end: 1 }]]);
  assert.deepEqual(run('path(.a[0] | getpath([0]))', { a: [[5]] }), [['a', 0, 0]]);
  fails('path({"a":1} | getpath(["a"]))', { a: 1 }, 'Invalid path expression with result 1');
  fails('1 | path(getpath(["a"]))', null, 'Cannot index number with string ("a")');
});

test('paths walks every path but the input’s own', () => {
  assert.deepEqual(run('[paths]', [1, [[], { a: 2 }]]), [[[0], [1], [1, 0], [1, 1], [1, 1, 'a']]]);
  assert.deepEqual(run('[paths]', {}), [[]]);
  assert.deepEqual(run('[paths]', { a: {} }), [[['a']]]);
  assert.deepEqual(run('[paths]', { a: { b: 1 } }), [[['a'], ['a', 'b']]]);
  assert.deepEqual(run('[paths]', [[]]), [[[0]]]);
  assert.deepEqual(run('[paths]', { a: null }), [[['a']]]);
  assert.deepEqual(run('[paths]', 1), [[]]);
  assert.deepEqual(run('[paths]', { a: [1, { b: 2 }] }), [[['a'], ['a', 0], ['a', 1], ['a', 1, 'b']]]);
  assert.deepEqual(run('[paths]', { b: 2, a: 1 }), [[['b'], ['a']]]);
});

test('paths(f) runs f on every value, the input included', () => {
  assert.deepEqual(run('[paths(. > 1)]', [1, 2, 3]), [[[1], [2]]]);
  assert.deepEqual(run('[paths(true, true)]', [1]), [[[0], [0]]]);
  assert.deepEqual(run('[paths(true, false)]', [1, 2]), [[[0], [1]]]);
  assert.deepEqual(run('[paths(.)]', [0, 1]), [[[0], [1]]]);
  assert.deepEqual(run('[paths(. == 1)]', [1, 2]), [[[0]]]);
  assert.deepEqual(run('[paths(. == null)]', { a: null, b: 1 }), [[['a']]]);
  assert.deepEqual(run('[paths(. == 2)]', { a: [1, { b: 2 }] }), [[['a', 1, 'b']]]);
  assert.deepEqual(run('[paths(empty)]', [1, 2]), [[]]);
  assert.deepEqual(run('[paths(select(. > 1))]', [1, 2, 3]), [[[1], [2]]]);
  fails('[paths(error)]', [1], [1]);
  fails('path(paths)', { a: 1 }, 'Invalid path expression with result ["a"]');
});

test('this design’s two answers that differ from jq 1.8.2', () => {
  assert.deepEqual(run('path(.a | 1)', { a: 1 }), [['a']]);
  assert.deepEqual(run('1 | path(1)', null), [[]]);
  fails('. as $d | path([] | $d | .a)', { a: 1 }, 'Invalid path expression near attempt to access element "a" of {"a":1}');
});
