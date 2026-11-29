// L26-paths: path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`, `,`, access, slices,
// iteration, calls, `as` and def. Every expectation below was checked against the jq 1.8.2 binary.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { compile } from '../src/compile.js';
import { Env } from '../src/core/env.js';
import { getPath, pathsOf } from '../src/eval/paths.js';

const run = (filter, input) => [...jq(filter, input)];
// Paths hold {start, end} objects with a null prototype, so compare as JSON text.
const eq = (filter, input, expected) => assert.equal(JSON.stringify(run(filter, input)), JSON.stringify(expected));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('path of the basics', () => {
  eq('path(.)', 42, [[]]);
  eq('path(.a)', { a: 1 }, [['a']]);
  eq('path(.a, .b)', { a: 1, b: 2 }, [['a'], ['b']]);
  eq('path(.a | .b)', { a: { b: 2 } }, [['a', 'b']]);
  eq('path(.a.b)', {}, [['a', 'b']]);
  eq('path(.foo[0,1])', null, [['foo', 0], ['foo', 1]]);
  eq('path(.a[path(.b)[0]])', { a: { b: 0 } }, [['a', 'b']]);
  eq('path(.a | .b[0])', { a: { b: [9] } }, [['a', 'b', 0]]);
  fails('path(1)', null, 'Invalid path expression with result 1');
  // NOTE: path(.a | 1) on {"a":1} is jq's "Invalid path expression with result 1", but this tree gives
  // [["a"]]: a Literal has no path evaluator of its own, so core's identity rule keeps the path of a value
  // identical to it, and core's identical() compares numbers by value. That rule lives in src/core/eval.js,
  // outside this leaf; see docs/leaves/L26-paths.md.
  fails('path(.a, 1)', { a: 1 }, 'Invalid path expression with result 1');
});

test('path of access, slices and iteration', () => {
  eq('path(.[])', { a: 1 }, [['a']]);
  eq('path(.[0])', [10, 20], [[0]]);
  eq('path(.[1:3])', [10, 20, 30, 40], [[{ start: 1, end: 3 }]]);
  eq('path(.[1:])', [10, 20, 30], [[{ start: 1, end: null }]]);
  eq('path(.[:2])', [10, 20, 30], [[{ start: null, end: 2 }]]);
  eq('path(.a[1:2])', { a: [10, 20, 30] }, [['a', { start: 1, end: 2 }]]);
  eq('path(.[1:2] | .[0])', [10, 20, 30], [[{ start: 1, end: 2 }, 0]]);
  eq('path(.[(0,1):(2,3)])', [10, 20, 30, 40], [
    [{ start: 0, end: 2 }],
    [{ start: 0, end: 3 }],
    [{ start: 1, end: 2 }],
    [{ start: 1, end: 3 }],
  ]);
  eq('path(.a[.b])', { a: [10, 20], b: 1 }, [['a', 1]]);
  eq('path(.[[1]])', [[1, 2], [1]], [[[1]]]);
  fails('path(.[])', 1, 'Cannot iterate over number (1)');
  fails('path(.a[0])', { a: 1 }, 'Cannot index number with number (0)');
  fails('path(.[1:2])', 1, 'Cannot index number with object ({"start":1,"end":2})');
  fails('path(1 | .a)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[])', null, 'Invalid path expression near attempt to iterate through 1');
  fails('path(1 | .[1:2])', null, 'Invalid path expression near attempt to access element {"start":1,"end":2} of 1');
  fails('path(.a | map(select(.b == 0)))', { a: [{ b: 0 }] }, 'Invalid path expression with result [{"b":0}]');
  fails(
    'path(.a | map(select(.b == 0)) | .[0])',
    { a: [{ b: 0 }] },
    'Invalid path expression near attempt to access element 0 of [{"b":0}]',
  );
});

test('the optional form in path mode', () => {
  eq('path(.a?)', 1, []);
  eq('path(.a?)', null, [['a']]);
  eq('path(.[]?)', 1, []);
  eq('path(.a[0]?)', { a: 1 }, []);
  eq('path(.a | .b?)', { a: 1 }, []);
  eq('path(.[0]?)', null, [[0]]);
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[]?)', null, 'Invalid path expression near attempt to iterate through 1');
});

test('path through calls and defs', () => {
  eq('path(.[] | select(.>3))', [1, 5, 3], [[1]]);
  eq('path(.a | select(.>0))', { a: 5 }, [['a']]);
  eq('path(.a | select(.>0))', { a: -1 }, []);
  eq('path(.a | arrays)', { a: [1] }, [['a']]);
  eq('path(def f: .a; f)', { a: 1 }, [['a']]);
  eq('path(def f(g): g; f(.a))', { a: 1 }, [['a']]);
  eq('path(def f: .a; def g: f | .b; g)', { a: { b: 2 } }, [['a', 'b']]);
  fails('path(.a | not)', { a: true }, 'Invalid path expression with result false');
  fails('path(.a | length)', { a: 'xy' }, 'Invalid path expression with result 2');
  fails('path(.a | length)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.a | keys)', { a: { b: 1 } }, 'Invalid path expression with result ["b"]');
  fails('path(def f($x): $x; f(.a))', { a: 1 }, 'Invalid path expression with result 1');
});

test('path through as', () => {
  eq('path(. as $x | $x)', { a: 1 }, [[]]);
  eq('path(.a as $x | .b)', { a: 1 }, [['b']]);
  eq('path(.a as $x | .)', { a: 1 }, [[]]);
  eq('path(.[] as $x | .)', [5, 6], [[], []]);
  eq('path(.a | . as $x | $x)', { a: 1 }, [['a']]);
  fails('path(.a as $x | $x)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.a as $x | $x.b)', { a: { b: 2 } }, 'Invalid path expression near attempt to access element "b" of {"b":2}');
  fails('path((1 | .a) as $x | .)', null, 'Cannot index number with string ("a")');
});

test('getpath', () => {
  eq('getpath(["a"])', { a: 42 }, [42]);
  eq('getpath(["a","b"])', { a: { b: 7 } }, [7]);
  eq('getpath(["x"])', { a: 1 }, [null]);
  eq('getpath([])', { a: 1 }, [{ a: 1 }]);
  eq('getpath([{"start":1,"end":3}])', [10, 20, 30], [[20, 30]]);
  eq('getpath(.p[])', { p: [['a'], ['b']], a: 1, b: 2 }, [1, 2]);
  eq('path(getpath(["a"]))', { a: 42 }, [['a']]);
  eq('path(getpath(["x"]))', { a: 1 }, [['x']]);
  eq('path(.a | getpath(["b"]))', { a: { b: 2 } }, [['a', 'b']]);
  eq('path(.a | getpath([]))', { a: { b: 2 } }, [['a']]);
  eq('path(getpath(.p[]))', { p: [['a'], ['b']], a: 1, b: 2 }, [['a'], ['b']]);
  fails('getpath(1)', { a: 1 }, 'Path must be specified as an array');
  fails('getpath("a")', { a: 1 }, 'Path must be specified as an array');
  fails('getpath([1])', { a: 1 }, 'Cannot index object with number (1)');
  fails('getpath([{"start":1}])', [10, 20], 'Array/string slice indices must be integers');
  fails('path(1 | getpath(["a"]))', { a: 1 }, 'Cannot index number with string ("a")');
  assert.equal(getPath({ a: { b: 3 } }, ['a', 'b']), 3);
  assert.equal(getPath([10, 20], [0]), 10);
  assert.throws(() => getPath({ a: 1 }, 1), (e) => e.name === 'JqError' && e.value === 'Path must be specified as an array');
});

test('paths and paths(f)', () => {
  eq('[paths]', [1, [[], { a: 2 }]], [[[0], [1], [1, 0], [1, 1], [1, 1, 'a']]]);
  eq('[paths]', { a: 1, b: [2, 3] }, [[['a'], ['b'], ['b', 0], ['b', 1]]]);
  eq('[paths]', 5, [[]]);
  eq('[paths]', [], [[]]);
  eq('[paths(.)]', { a: { b: 1 } }, [[['a'], ['a', 'b']]]);
  eq('[paths(1)]', { a: 1 }, [[['a']]]);
  eq('[paths(1,2)]', { a: 1, b: 2 }, [[['a'], ['a'], ['b'], ['b']]]);
  eq('[paths(empty)]', { a: 1 }, [[]]);
  eq('[paths(select(.>0))]', { a: 1, b: -1 }, [[['a']]]);
  eq('[paths(false)]', { a: 1, b: false }, [[]]);
  eq('[paths(length)]', { a: 'xy', b: 1 }, [[['a'], ['b']]]);
  fails('[paths(.a)]', { a: 1 }, 'Cannot index number with string ("a")');
  fails('[paths(.+1)]', { a: 1 }, 'object ({"a":1}) and number (1) cannot be added');
  fails('path(paths)', { a: 1 }, 'Invalid path expression with result ["a"]');
  fails('path(path(.a))', { a: 1 }, 'Invalid path expression with result ["a"]');
});

test('pathsOf', () => {
  assert.equal(JSON.stringify([...pathsOf(compile('.a'), { a: 1 }, Env.empty())]), JSON.stringify([['a']]));
  assert.equal(JSON.stringify([...pathsOf(compile('.a | .b'), { a: { b: 2 } }, Env.empty())]), JSON.stringify([['a', 'b']]));
  assert.throws(
    () => [...pathsOf(compile('.a | length'), { a: 1 }, Env.empty())],
    (e) => e.name === 'JqError' && e.value === 'Invalid path expression with result 1',
  );
});
