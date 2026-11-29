// L26-paths: path(f), getpath, paths and paths(f), and path mode for `.`, `|`, `,`, access, slices, iteration,
// calls, `as` and def — jq's invalid-path-expression errors, the optional forms, and getpath's own errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { getPath, pathsOf } from '../src/eval/paths.js';
import { Env } from '../src/core/env.js';
import { compile } from '../src/compile.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) =>
  assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('path of the basic shapes', () => {
  assert.deepEqual(run('path(.a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.a.b)', { a: { b: 2 } }), [['a', 'b']]);
  assert.deepEqual(run('path(.[0])', [10, 20]), [[0]]);
  assert.deepEqual(run('path(.[])', [10, 20]), [[0], [1]]);
  assert.deepEqual(run('path(.[1:3])', [1, 2, 3, 4]), [[{ start: 1, end: 3 }]]);
  assert.deepEqual(run('path(.[:2])', [1, 2, 3]), [[{ start: null, end: 2 }]]);
  assert.deepEqual(run('path(.[1:])', [1, 2, 3]), [[{ start: 1, end: null }]]);
  assert.deepEqual(run('path(.)', 42), [[]]);
  assert.deepEqual(run('path(.a, .b)', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path(.a | .b)', { a: { b: 3 } }), [['a', 'b']]);
  assert.deepEqual(run('path(.a | .b | .c)', { a: { b: { c: 4 } } }), [['a', 'b', 'c']]);
  assert.deepEqual(run('path(.foo[0,1])', null), [['foo', 0], ['foo', 1]]);
  assert.deepEqual(run('path(.a[1,2])', { a: [10, 20, 30] }), [['a', 1], ['a', 2]]);
  assert.deepEqual(run('path(.[] | .[])', [[1, 2], [3]]), [[0, 0], [0, 1], [1, 0]]);
  assert.deepEqual(run('path(.[0,0])', [9]), [[0], [0]]);
  assert.deepEqual(run('path(.[] | select(.>3))', [1, 5, 3]), [[1]]);
  assert.deepEqual(run('path(.a[path(.b)[0]])', { a: { b: 0 } }), [['a', 'b']]);
});

test('path through calls, binders and defs', () => {
  assert.deepEqual(run('path(. as $x | .a)', { a: 9 }), [['a']]);
  assert.deepEqual(run('path(def f: .a; f)', { a: 9 }), [['a']]);
  assert.deepEqual(run('path(.a | .[0])', { a: [{ b: 0 }] }), [['a', 0]]);
  assert.deepEqual(run('path(.[0] | .b)', [{ b: 5 }]), [[0, 'b']]);
  assert.deepEqual(run('path(.a | empty)', { a: 1 }), []);
  assert.deepEqual(run('path(empty)', null), []);
});

test('the optional forms give no path and no error', () => {
  assert.deepEqual(run('path(.a?)', 1), []);
  assert.deepEqual(run('path(.[]?)', 1), []);
  assert.deepEqual(run('path(.a.b?)', { a: 1 }), []);
  assert.deepEqual(run('path(.[]?)', { a: 1 }), [['a']]);
});

test('a non-path at the end of path(f)', () => {
  fails('path(1)', null, 'Invalid path expression with result 1');
  fails('path("x")', null, 'Invalid path expression with result "x"');
  fails('path(1+2)', null, 'Invalid path expression with result 3');
  fails('path(.a | map(select(.b == 0)))', { a: [{ b: 0 }] }, 'Invalid path expression with result [{"b":0}]');
  fails('path(.a as $x | $x)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(paths)', [1, 2], 'Invalid path expression with result [0]');
});

test('a non-path reaching an index, a slice or an iteration', () => {
  fails('path(1 | .a)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[])', null, 'Invalid path expression near attempt to iterate through 1');
  fails('path(1 | .[0:1])', null, 'Invalid path expression near attempt to access element {"start":0,"end":1} of 1');
  fails(
    'path(.a | map(select(.b == 0)) | .[0])',
    { a: [{ b: 0 }] },
    'Invalid path expression near attempt to access element 0 of [{"b":0}]',
  );
  fails(
    'path(.a | map(select(.b == 0)) | .c)',
    { a: [{ b: 0 }] },
    'Invalid path expression near attempt to access element "c" of [{"b":0}]',
  );
  fails(
    'path(.a | map(select(.b == 0)) | .[])',
    { a: [{ b: 0 }] },
    'Invalid path expression near attempt to iterate through [{"b":0}]',
  );
  // The optional form still raises an invalid-path error: the path is checked before the index.
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(1 | .[0:1]?)', null, 'Invalid path expression near attempt to access element {"start":0,"end":1} of 1');
});

test('getpath', () => {
  assert.deepEqual(run('getpath(["a",0])', { a: [7] }), [7]);
  assert.deepEqual(run('getpath(["x"])', { a: 1 }), [null]);
  assert.deepEqual(run('getpath([])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('getpath([{"start":0,"end":1}])', [10, 20]), [[10]]);
  assert.deepEqual(run('getpath([0,{"start":0,"end":1}])', [[10, 20]]), [[10]]);
  assert.deepEqual(getPath({ a: { b: 3 } }, ['a', 'b']), 3);
  assert.deepEqual(getPath({ a: 1 }, ['x']), null);
  fails('getpath([0])', { a: 1 }, 'Cannot index object with number (0)');
  fails('getpath(["a",0])', { a: {} }, 'Cannot index object with number (0)');
  fails('getpath("a")', { a: 1 }, 'Path must be specified as an array');
  assert.throws(() => getPath({ a: 1 }, 'a'), (e) => e.value === 'Path must be specified as an array');
});

test('getpath in path mode', () => {
  assert.deepEqual(run('path(getpath(["a"]))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(getpath(["x"]))', { a: 1 }), [['x']]);
  assert.deepEqual(run('path(.a | getpath(["b"]))', { a: { b: 5 } }), [['a', 'b']]);
  assert.deepEqual(run('path(.a | getpath(["b"]) | getpath(["c"]))', { a: { b: { c: 8 } } }), [['a', 'b', 'c']]);
  assert.deepEqual(run('path(.[] | getpath([0]))', [[1, 2], [3, 4]]), [[0, 0], [1, 0]]);
  assert.deepEqual(run('path(.a | getpath([]))', { a: 5 }), [['a']]);
  assert.deepEqual(run('path(.a | getpath([]) | .b)', { a: { b: 6 } }), [['a', 'b']]);
  fails('path(1 | getpath(["a"]))', null, 'Cannot index number with string ("a")');
  fails('path(1 | getpath([]))', null, 'Invalid path expression with result 1');
  fails('path(.a | getpath("x"))', { a: 1 }, 'Path must be specified as an array');
});

test('paths', () => {
  assert.deepEqual(run('[paths]', [1, [[], { a: 2 }]]), [[[0], [1], [1, 0], [1, 1], [1, 1, 'a']]]);
  assert.deepEqual(run('[paths]', {}), [[]]);
  assert.deepEqual(run('[paths]', []), [[]]);
  assert.deepEqual(run('[paths]', null), [[]]);
  assert.deepEqual(run('[paths]', 5), [[]]);
  assert.deepEqual(run('[paths]', 'ab'), [[]]);
  assert.deepEqual(run('[paths(.>1)]', [1, 2, 3]), [[[1], [2]]]);
  assert.deepEqual(run('[paths(. == 2)]', [1, 2, 3]), [[[1]]]);
  assert.deepEqual(run('[paths(., .)]', [1, 2]), [[[0], [0], [1], [1]]]);
  assert.deepEqual(run('[paths(.==null)]', [null, 1]), [[[0]]]);
  fails('path(.a | paths)', { a: [1, 2] }, 'Invalid path expression with result [0]');
  fails('path(.a | paths(.>1))', { a: [1, 2, 3] }, 'Invalid path expression with result [1]');
});

test('pathsOf', () => {
  const env = Env.empty();
  assert.deepEqual([...pathsOf(compile('.a.b'), { a: { b: 1 } }, env)], [['a', 'b']]);
  assert.throws(() => [...pathsOf(compile('1'), null, env)], (e) => e.value === 'Invalid path expression with result 1');
});
