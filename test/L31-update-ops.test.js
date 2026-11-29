// L31-update-ops: `+=` `-=` `*=` `/=` `%=` `//=`, checked against jq 1.8.2: the right side drives,
// outermost, on the original input — one whole updated input per output it yields, none at all when it
// yields none — and each path takes its value as updated so far combined with that output.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JqCompileError, jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('the public examples: ex1, ex2, ex3', () => {
  assert.deepEqual(run('.[] += 2, .[] *= 2, .[] -= 2, .[] /= 2, .[] %=2', [1, 3, 5]), [
    [3, 5, 7], [2, 6, 10], [-1, 1, 3], [0.5, 1.5, 2.5], [1, 1, 1],
  ]);
  assert.deepEqual(run('.foo += .foo', { foo: 2 }), [{ foo: 4 }]);
  assert.deepEqual(run('.[] //= .[0]', ['hello', true, false, [false], null]), [['hello', true, 'hello', [false], 'hello']]);
});

test('each operator on the value at the path', () => {
  assert.deepEqual(run('.a += 1', { a: 1 }), [{ a: 2 }]);
  assert.deepEqual(run('.a -= 1', { a: 1 }), [{ a: 0 }]);
  assert.deepEqual(run('.a *= 3', { a: 2 }), [{ a: 6 }]);
  assert.deepEqual(run('.a /= 2', { a: 5 }), [{ a: 2.5 }]);
  assert.deepEqual(run('.a %= 3', { a: 7 }), [{ a: 1 }]);
  assert.deepEqual(run('.a += "x"', { a: 'ab' }), [{ a: 'abx' }]);
  assert.deepEqual(run('.a *= 2', { a: 'ab' }), [{ a: 'abab' }]);
  assert.deepEqual(run('.a *= {"y":2}', { a: { x: 1 } }), [{ a: { x: 1, y: 2 } }]);
  assert.deepEqual(run('.a /= ","', { a: 'a,b' }), [{ a: ['a', 'b'] }]);
  assert.deepEqual(run('.a += [3]', { a: [1, 2] }), [{ a: [1, 2, 3] }]);
  assert.deepEqual(run('.a -= .a', { a: 1 }), [{ a: 0 }]);
  assert.deepEqual(run('.b += 1', {}), [{ b: 1 }]);
  assert.deepEqual(run('.a += 1', null), [{ a: 1 }]);
  assert.deepEqual(run('.a += 1', { a: null }), [{ a: 1 }]);
});

test('the right side drives, outermost, on the original input', () => {
  assert.deepEqual(run('.a += (1,2)', { a: 1 }), [{ a: 2 }, { a: 3 }]);
  assert.deepEqual(run('(.a, .b) += (1,2)', { a: 1, b: 10 }), [{ a: 2, b: 11 }, { a: 3, b: 12 }]);
  assert.deepEqual(run('(.a, .a) += (1,2)', { a: 1 }), [{ a: 3 }, { a: 5 }]);
  assert.deepEqual(run('(.a, .b) += .a', { a: 1, b: 10 }), [{ a: 2, b: 11 }]);
  assert.deepEqual(run('.a += .b', { a: 1, b: 2 }), [{ a: 3, b: 2 }]);
  assert.deepEqual(run('.a += empty', { a: 1 }), []);
  assert.deepEqual(run('.a += 1, .b += 2', { a: 1, b: 2 }), [{ a: 2, b: 2 }, { a: 1, b: 4 }]);
  assert.deepEqual(run('.a += 1 | .a += 1', { a: 1 }), [{ a: 3 }]);
});

test('the walk is sequential: each path reads the value as updated so far', () => {
  assert.deepEqual(run('(.a, .a) += 1', { a: 1 }), [{ a: 3 }]);
  assert.deepEqual(run('(.a, .b) += 1', { a: 1, b: 2 }), [{ a: 2, b: 3 }]);
  assert.deepEqual(run('.[] += 2', { a: 1 }), [{ a: 3 }]);
  assert.deepEqual(run('def inc: .a += 1; inc', { a: 1 }), [{ a: 2 }]);
});

test('//= keeps a set value and takes the right side otherwise', () => {
  assert.deepEqual(run('.a //= 5', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('.a //= 5', { a: 0 }), [{ a: 0 }]);
  assert.deepEqual(run('.a //= 5', { a: [] }), [{ a: [] }]);
  assert.deepEqual(run('.a //= 5', { a: false }), [{ a: 5 }]);
  assert.deepEqual(run('.a //= 5', { a: null }), [{ a: 5 }]);
  assert.deepEqual(run('(.a, .b) //= 5', { a: 1, b: null }), [{ a: 1, b: 5 }]);
  assert.deepEqual(run('(.a, .b) //= (1,2)', { a: null, b: null }), [{ a: 1, b: 1 }, { a: 2, b: 2 }]);
  assert.deepEqual(run('.a //= (false, 5)', { a: false }), [{ a: false }, { a: 5 }]);
  assert.deepEqual(run('.a //= empty', { a: null }), []);
});

test('//= still draws the right side when the value is already set', () => {
  assert.deepEqual(run('.a //= (1,2)', { a: 1 }), [{ a: 1 }, { a: 1 }]);
  fails('.a //= error("x")', { a: 1 }, 'x');
  fails('.a //= (1, error("x"))', { a: null }, 'x');
});

test('operator errors are the operator’s own', () => {
  fails('.a -= 1', { a: null }, 'null (null) and number (1) cannot be subtracted');
  fails('.a += 1', { a: 'x' }, 'string ("x") and number (1) cannot be added');
  fails('.a %= 0', { a: 5 }, 'number (5) and number (0) cannot be divided (remainder) because the divisor is zero');
  fails('.a /= 0', { a: 5 }, 'number (5) and number (0) cannot be divided because the divisor is zero');
  fails('.a *= 2', { a: [1] }, 'array ([1]) and number (2) cannot be multiplied');
  fails('.a += error("x")', { a: 1 }, 'x');
});

test('slices, extension and the optional step', () => {
  assert.deepEqual(run('.[0:2] += [9]', [1, 2, 3, 4]), [[1, 2, 9, 3, 4]]);
  assert.deepEqual(run('.[0:2] //= 5', [1, 2, 3, 4]), [[1, 2, 3, 4]]);
  assert.deepEqual(run('.[5] += 1', [1, 2]), [[1, 2, null, null, null, 1]]);
  assert.deepEqual(run('.a? += 1', 5), [5]);
  assert.deepEqual(run('.a? //= 1', 5), [5]);
  assert.deepEqual(run('(.[] | select(. > 10)) += 1', { a: 1 }), [{ a: 1 }]);
  fails('.[0:2] += 1', [1, 2, 3, 4], 'array ([1,2]) and number (1) cannot be added');
  fails('.a += 1', 5, 'Cannot index number with string ("a")');
});

test('a non-path left side raises jq’s invalid path expression', () => {
  assert.deepEqual(run('try ((.a + .b) += 1) catch .', { a: 1, b: 2 }), ['Invalid path expression with result 3']);
  assert.deepEqual(run('try (1 += 1) catch .', { a: 1 }), ['Invalid path expression with result 1']);
  assert.deepEqual(run('try ((1) += (1,2)) catch .', { a: 1 }), ['Invalid path expression with result 1']);
});

test('a right side that raises reports its error before any path error', () => {
  assert.deepEqual(run('try ((1) += error("x")) catch .', { a: 1 }), ['x']);
  assert.deepEqual(run('try ((.a | .+1) += error("x")) catch .', { a: 1 }), ['x']);
});

test('assignment-level precedence: no chaining, right side stops at //', () => {
  assert.throws(() => jq('.a += 1 += 2', { a: 1 }), JqCompileError);
  assert.deepEqual(run('.a += 1 + 2', { a: 1 }), [{ a: 4 }]);
  assert.deepEqual(run('.a += null // 2', { a: null }), [{ a: null }]);
});
