// L29-update: update-assignment `a |= f` and map_values(f), checked against jq 1.8.2: the update takes
// only the first output of f, an empty update deletes the path, and the walk is lazy and sequential, so
// f runs on the value as updated so far and a raising path stops the walk before a later path is looked at.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('map_values maps every value, first example of the leaf', () => {
  assert.deepEqual(run('map_values(.+1)', [0, 1, 2]), [[1, 2, 3]]);
  assert.deepEqual(run('map_values(.+1)', { a: 1, b: 2 }), [{ a: 2, b: 3 }]);
  assert.deepEqual(run('map_values(empty)', { a: 1, b: 2 }), [{}]);
});

test('a field update keeps the rest of the object', () => {
  assert.deepEqual(run('.foo |= .+1', { foo: 42 }), [{ foo: 43 }]);
  assert.deepEqual(run('.[0].a |= {"old":., "new":(.+1)}', [{ a: 1, b: 2 }]), [[{ a: { old: 1, new: 2 }, b: 2 }]]);
});

test('an update through a def runs on each path it is given', () => {
  assert.deepEqual(
    run('def inc(x): x |= .+1; inc(.[].a)', [{ a: 1, b: 2 }, { a: 2, b: 4 }, { a: 7, b: 8 }]),
    [[{ a: 2, b: 2 }, { a: 3, b: 4 }, { a: 8, b: 8 }]],
  );
});

test('getpath update builds what is missing and reports what cannot be indexed', () => {
  const input = [null, { b: 0 }, { a: 0 }, { a: null }, { a: [0, 1] }, { a: { b: 1 } }, { a: [{}] }, { a: [{ c: 3 }] }];
  assert.deepEqual(run('.[] | try (getpath(["a",0,"b"]) |= 5) catch .', input), [
    { a: [{ b: 5 }] },
    { b: 0, a: [{ b: 5 }] },
    'Cannot index number with number (0)',
    { a: [{ b: 5 }] },
    'Cannot index number with string ("b")',
    'Cannot index object with number (0)',
    { a: [{ b: 5 }] },
    { a: [{ c: 3, b: 5 }] },
  ]);
});

test('an empty update deletes, every such path together at the end', () => {
  assert.deepEqual(run('(.[] | select(. >= 2)) |= empty', [1, 5, 3, 0, 7]), [[1, 0]]);
  assert.deepEqual(run('.[] |= select(. % 2 == 0)', [0, 1, 2, 3, 4, 5]), [[0, 2, 4]]);
  assert.deepEqual(run('.foo[1,4,2,3] |= empty', { foo: [0, 1, 2, 3, 4, 5] }), [{ foo: [0, 5] }]);
  assert.deepEqual(run('.[] |= empty', [1, 2]), [[]]);
  assert.deepEqual(run('. |= empty', 5), [null]);
  assert.deepEqual(run('.[0:2] |= empty', [1, 2, 3, 4]), [[3, 4]]);
});

test('an update through a non-path raises jq\'s invalid path expression', () => {
  assert.deepEqual(run('try ((map(select(.a == 1))[].a) |= .+1) catch .', [{ a: 0 }, { a: 1 }]), ['Invalid path expression near attempt to iterate through [{"a":1}]']);
  assert.deepEqual(run('try ((map(.)) |= .) catch .', { a: 1 }), ['Invalid path expression with result [1]']);
  assert.deepEqual(run('try ((1) |= .) catch .', 5), ['Invalid path expression with result 1']);
  assert.deepEqual(run('try ((.a | .+1) |= .) catch .', { a: 1 }), ['Invalid path expression with result 2']);
});

test('an update of the root itself, with try inside the update', () => {
  assert.deepEqual(run('. |= try . catch .', 1), [1]);
  assert.deepEqual(run('. |= try 2', 1), [2]);
  assert.deepEqual(run('. |= try 2 catch 3', 1), [2]);
  assert.deepEqual(run('.a |= try error("z") catch 5', { a: 1 }), [{ a: 5 }]);
});

test('only the first output of the update is taken, f run no further', () => {
  assert.deepEqual(run('.a |= (1, error("x"))', { a: 0 }), [{ a: 1 }]);
  assert.deepEqual(run('.a |= (., .+1)', { a: 1 }), [{ a: 1 }]);
  fails('.a |= (error("x"), 1)', { a: 0 }, 'x');
});

test('the walk is sequential: f reads the value as updated so far', () => {
  assert.deepEqual(run('(.a, .a) |= .+1', { a: 1 }), [{ a: 3 }]);
  assert.deepEqual(run('(.a.b, .a) |= (if type == "object" then {x: (.b+10)} else .+100 end)', { a: { b: 1 } }), [{ a: { x: 111 } }]);
  assert.deepEqual(run('(.[], .[0]) |= .+10', [1, 2, 3]), [[21, 12, 13]]);
  assert.deepEqual(run('(.a, .a.b) |= if type == "object" then {} else 9 end', { a: { b: 1 } }), [{ a: { b: 9 } }]);
});

test('a raising path stops the walk before a later path is looked at', () => {
  assert.deepEqual(run('try ((.a, .b.c) |= error("f-ran")) catch .', { a: 1, b: 2 }), ['f-ran']);
  assert.deepEqual(run('try ((.a, .b) |= error("x")) catch .', { a: 1, b: 2 }), ['x']);
  assert.deepEqual(run('try (.foo.bar |= 1) catch .', { foo: 5 }), ['Cannot index number with string ("bar")']);
});

test('an update builds through null and extends arrays', () => {
  assert.deepEqual(run('.a.b |= 1', null), [{ a: { b: 1 } }]);
  assert.deepEqual(run('.b |= 2', { a: 1 }), [{ a: 1, b: 2 }]);
  assert.deepEqual(run('.b |= empty', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('.[0].a |= 1', null), [[{ a: 1 }]]);
  assert.deepEqual(run('.a[5] |= 9', { a: [1, 2] }), [{ a: [1, 2, null, null, null, 9] }]);
  assert.deepEqual(run('.[-1] |= 9', [1, 2, 3]), [[1, 2, 9]]);
  assert.deepEqual(run('.[-1] |= empty', [1, 2, 3]), [[1, 2]]);
});

test('slices update by replacing what they select', () => {
  assert.deepEqual(run('.[1:3] |= [9,9]', [0, 1, 2, 3, 4]), [[0, 9, 9, 3, 4]]);
  assert.deepEqual(run('.[1:3] |= empty', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  assert.deepEqual(run('.[5:5] |= [9]', [1, 2, 3]), [[1, 2, 3, 9]]);
  assert.deepEqual(run('.[0:2] |= [9]', [1, 2, 3]), [[9, 3]]);
  fails('.[1:3] |= 5', [1, 2, 3, 4], 'A slice of an array can only be assigned another array');
  fails('.[0:1] |= "x"', 'abc', 'Cannot update string slices');
});

test('map_values errors on a non-iterable, like .[] does', () => {
  assert.deepEqual(run('try map_values(.+1) catch .', 1), ['Cannot iterate over number (1)']);
  assert.deepEqual(run('try map_values(.+1) catch .', null), ['Cannot iterate over null (null)']);
  assert.deepEqual(run('try map_values(.+1) catch .', 'ab'), ['Cannot iterate over string ("ab")']);
});

test('no path means no change, and an optional step keeps a non-path unchanged', () => {
  assert.deepEqual(run('(.[] | select(. > 10)) |= .+1', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('.a? |= 1', 5), [5]);
  assert.deepEqual(run('.b? |= 1', { a: 1 }), [{ a: 1, b: 1 }]);
  assert.deepEqual(run('getpath(["a"]) |= 5', { a: 1 }), [{ a: 5 }]);
});
