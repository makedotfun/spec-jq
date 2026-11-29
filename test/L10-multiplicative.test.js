// L10-multiplicative: `*`, `/` and `%` over every pair of types, string repetition and division, object
// deep merge and jq's integer modulo, with every error message letter for letter.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { fromJS, newObject } from '../src/core/value.js';
import { divide, modulo, multiply } from '../src/eval/multiplicative.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const throws = (fn, value) => assert.throws(fn, (e) => e.name === 'JqError' && e.value === value);
const obj = (value) => fromJS(value);

test('numbers multiply, divide and modulo', () => {
  assert.deepEqual(run('10 * 20', null), [200]);
  assert.deepEqual(run('20 / 4', null), [5]);
  assert.deepEqual(run('7 / 2', null), [3.5]);
  assert.deepEqual(run('1 / 1e-17', null), [100000000000000000]);
  assert.deepEqual(run('25 % 7', null), [4]);
  assert.deepEqual(run('49732 % 472', null), [172]);
  assert.deepEqual(run('.[] % 7', [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7]),
    [0, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 0]);
  assert.equal(multiply(0, -5), -0);
  assert.equal(multiply(-0, 5), -0);
  assert.equal(multiply(1e308, 10), Infinity);
  assert.equal(divide(1e308, 1e-308), Infinity);
});

test('precedence and left associativity', () => {
  assert.deepEqual(run('16 / 4 / 2', null), [2]);
  assert.deepEqual(run('16 / 4 * 2', null), [8]);
  assert.deepEqual(run('2 * 3 % 4', null), [2]);
});

test('string repetition', () => {
  assert.deepEqual(run('"ab" * 3', null), ['ababab']);
  assert.deepEqual(run('3 * "ab"', null), ['ababab']);
  assert.deepEqual(run('.[] * 3', ['a', 'ab', 'abc']), ['aaa', 'ababab', 'abcabcabc']);
  assert.deepEqual(run('. * 100000', 'abc').map((s) => s.length), [300000]);
  assert.deepEqual(run('. * 1000000000', ''), ['']);
  assert.equal(multiply('ab', 2.5), 'abab');
  assert.equal(multiply(2.5, 'ab'), 'abab');
  assert.equal(multiply('ab', 0), '');
  assert.equal(multiply('ab', -1), null);
  assert.equal(multiply('ab', -0.5), null);
  assert.equal(multiply('', 1000000000), '');
  assert.equal(multiply('é', 3), 'ééé');
  throws(() => multiply('ab', 1e10), 'Repeat string result too long');
  throws(() => multiply('a', 2147483647), 'Repeat string result too long');
  fails('"ab" * 1e10', null, 'Repeat string result too long');
});

test('string division', () => {
  assert.deepEqual(run('"a,b,c" / ","', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"a, bc, def" / ", "', null), [['a', 'bc', 'def']]);
  assert.deepEqual(run('"abc" / ""', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"éü" / ""', null), [['é', 'ü']]);
  assert.deepEqual(run('"😀ab" / ""', null), [['😀', 'a', 'b']]);
  assert.deepEqual(divide('', ','), []);
  assert.deepEqual(divide('', ''), []);
  assert.deepEqual(divide('abc', 'x'), ['abc']);
  assert.deepEqual(divide('a,,b', ','), ['a', '', 'b']);
  assert.deepEqual(divide('abc', 'bc'), ['a', '']);
  assert.deepEqual(divide('abc', 'abc'), ['', '']);
  assert.deepEqual(divide('a,b,', ','), ['a', 'b', '']);
  assert.deepEqual(divide(',a,b', ','), ['', 'a', 'b']);
  assert.deepEqual(divide('aaa', 'aa'), ['', 'a']);
  assert.deepEqual(divide('aaaa', 'aa'), ['', '', '']);
});

test('object deep merge', () => {
  assert.deepEqual(
    multiply(obj({ k: { a: 1, b: 2 } }), obj({ k: { a: 0, c: 3 } })),
    obj({ k: { a: 0, b: 2, c: 3 } }),
  );
  assert.deepEqual(
    multiply(obj({ k: { a: 1, b: 2 }, hello: { x: 1 } }), obj({ k: { a: 0, c: 3 }, hello: 1 })),
    obj({ k: { a: 0, b: 2, c: 3 }, hello: 1 }),
  );
  assert.deepEqual(
    multiply(obj({ a: { b: 1 }, c: { d: 2 }, e: 5 }), obj({ a: { b: 2 }, c: { d: 3, f: 9 } })),
    obj({ a: { b: 2 }, c: { d: 3, f: 9 }, e: 5 }),
  );
  // Arrays under a shared key are replaced, never joined; a scalar clash takes the right side.
  assert.deepEqual(multiply(obj({ a: { b: [1] } }), obj({ a: { b: [2] } })), obj({ a: { b: [2] } }));
  assert.deepEqual(multiply(obj({ a: 1 }), obj({ a: { b: 2 } })), obj({ a: { b: 2 } }));
  assert.deepEqual(multiply(obj({ a: { b: 1 } }), obj({ a: 2 })), obj({ a: 2 }));
  assert.deepEqual(multiply(obj({ a: 1 }), obj({ a: null })), obj({ a: null }));
  assert.deepEqual(multiply(obj({ a: null }), obj({ a: 1 })), obj({ a: 1 }));
  assert.deepEqual(
    multiply(obj({ a: { b: { c: [1, 2] } } }), obj({ a: { b: { c: [3], d: 4 } } })),
    obj({ a: { b: { c: [3], d: 4 } } }),
  );
  assert.deepEqual(multiply(obj({}), obj({ a: 1 })), obj({ a: 1 }));
  assert.deepEqual(multiply(obj({ a: 1 }), obj({})), obj({ a: 1 }));
});

test('merge does not change its inputs', () => {
  const left = obj({ a: { b: 1 }, c: 2 });
  const right = obj({ a: { d: 3 } });
  assert.deepEqual(multiply(left, right), obj({ a: { b: 1, d: 3 }, c: 2 }));
  assert.deepEqual(left, obj({ a: { b: 1 }, c: 2 }));
  assert.deepEqual(right, obj({ a: { d: 3 } }));
});

test('merge depth limit', () => {
  const nest = (depth) => {
    let value = 1;
    for (let i = 0; i < depth; i++) {
      const level = newObject();
      level.a = value;
      value = level;
    }
    return value;
  };
  let merged = multiply(nest(10001), nest(10001));
  for (let i = 0; i < 10001; i++) merged = merged.a;
  assert.equal(merged, 1);
  throws(() => multiply(nest(10002), nest(10002)), 'Object merge too deep');
});

test('integer modulo', () => {
  assert.equal(modulo(5.5, 2), 1);
  assert.equal(modulo(5, 2.5), 1);
  assert.equal(modulo(5.5, 2.5), 1);
  assert.equal(modulo(-5.5, 2), -1);
  assert.equal(modulo(5, -3), 2);
  assert.equal(modulo(-5, -3), -2);
  assert.equal(modulo(0, 5), 0);
  assert.equal(modulo(0.5, 5), 0);
  assert.equal(modulo(5, 1.5), 0);
  assert.equal(modulo(5, 2.9), 1);
  assert.equal(modulo(-5, -1), 0);
  assert.equal(modulo(5, -1), 0);
  assert.equal(modulo(1e20, 7), 0);
  assert.equal(modulo(-1e20, 7), -1);
  assert.equal(modulo(1e300, 7), 0);
  assert.equal(modulo(1e18, 7), 1);
  assert.equal(modulo(1e19, 7), 0);
  assert.equal(modulo(4611686018427387904, 7), 4);
  // 2 ** 53 and 2 ** 63: the decimal literals 9007199254740993 and 9223372036854775807 round to these
  // doubles, and the gate forbids lossy literals, so the powers are written out.
  assert.equal(modulo(2 ** 53, 7), 4);
  assert.equal(modulo(2 ** 63, 7), 0);
  assert.equal(modulo(-(2 ** 63), 7), -1);
  assert.equal(modulo(2 ** 63, -1), 0);
  assert.equal(modulo(5, 2 ** 63), 5);
  assert.equal(modulo(1e308 * 10, 5), 2);
  assert.equal(modulo(5, 1e308 * 10), 5);
  assert.ok(Number.isNaN(modulo(NaN, 5)));
  assert.ok(Number.isNaN(modulo(5, NaN)));
  throws(() => modulo(5, 0.5), 'number (5) and number (0.5) cannot be divided (remainder) because the divisor is zero');
  throws(() => modulo(5, 1e-17), 'number (5) and number (1e-17) cannot be divided (remainder) because the divisor is zero');
});

test('division by zero', () => {
  fails('1 / 0', null, 'number (1) and number (0) cannot be divided because the divisor is zero');
  fails('0 / 0', null, 'number (0) and number (0) cannot be divided because the divisor is zero');
  fails('. / 0', -1, 'number (-1) and number (0) cannot be divided because the divisor is zero');
  fails('5 % 0', null, 'number (5) and number (0) cannot be divided (remainder) because the divisor is zero');
  fails('0 % 0', null, 'number (0) and number (0) cannot be divided (remainder) because the divisor is zero');
  fails('. % 0', -5, 'number (-5) and number (0) cannot be divided (remainder) because the divisor is zero');
  fails('5 % 0.5', null, 'number (5) and number (0.5) cannot be divided (remainder) because the divisor is zero');
});

test('type errors', () => {
  fails('null * 5', null, 'null (null) and number (5) cannot be multiplied');
  fails('5 * null', null, 'number (5) and null (null) cannot be multiplied');
  fails('null * null', null, 'null (null) and null (null) cannot be multiplied');
  fails('1 * true', null, 'number (1) and boolean (true) cannot be multiplied');
  fails('true * true', null, 'boolean (true) and boolean (true) cannot be multiplied');
  fails('"ab" * "cd"', null, 'string ("ab") and string ("cd") cannot be multiplied');
  fails('"ab" * true', null, 'string ("ab") and boolean (true) cannot be multiplied');
  fails('null / 5', null, 'null (null) and number (5) cannot be divided');
  fails('5 / null', null, 'number (5) and null (null) cannot be divided');
  fails('1 / "a"', null, 'number (1) and string ("a") cannot be divided');
  fails('"a" / 1', null, 'string ("a") and number (1) cannot be divided');
  fails('true / 1', null, 'boolean (true) and number (1) cannot be divided');
  fails('null % 5', null, 'null (null) and number (5) cannot be divided (remainder)');
  fails('5 % null', null, 'number (5) and null (null) cannot be divided (remainder)');
  fails('1 % "a"', null, 'number (1) and string ("a") cannot be divided (remainder)');
  fails('"a" % 1', null, 'string ("a") and number (1) cannot be divided (remainder)');
  fails('true % true', null, 'boolean (true) and boolean (true) cannot be divided (remainder)');
  throws(() => multiply([1], 2), 'array ([1]) and number (2) cannot be multiplied');
  throws(() => multiply(2, [1]), 'number (2) and array ([1]) cannot be multiplied');
  throws(() => multiply(obj({}), []), 'object ({}) and array ([]) cannot be multiplied');
  throws(() => multiply([], obj({})), 'array ([]) and object ({}) cannot be multiplied');
  throws(() => divide([1], [2]), 'array ([1]) and array ([2]) cannot be divided');
  throws(() => divide(obj({}), obj({})), 'object ({}) and object ({}) cannot be divided');
  throws(() => modulo(obj({}), obj({})), 'object ({}) and object ({}) cannot be divided (remainder)');
});
