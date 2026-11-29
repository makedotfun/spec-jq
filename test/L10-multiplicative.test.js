// L10-multiplicative: `*`, `/` and `%` over numbers, strings and objects, with jq 1.8.2's messages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { divide, modulo, multiply } from '../src/eval/multiplicative.js';

const run = (filter, input) => [...jq(filter, input)];
const runJ = (filter, input) => run(filter, input).map((v) => JSON.stringify(v));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('numbers multiply, divide and take the remainder', () => {
  assert.deepEqual(run('10 * 20', null), [200]);
  assert.deepEqual(run('20 / .', 4), [5]);
  assert.deepEqual(run('1 / 1e-17', null), [100000000000000000]);
  assert.deepEqual(run('25 % 7', null), [4]);
  assert.deepEqual(run('49732 % 472', null), [172]);
  assert.deepEqual(run('.[] % 7', [-7, -6, -1, 0, 1, 6, 7]), [0, -6, -1, 0, 1, 6, 0]);
  assert.deepEqual(run('-0.5 % 2', null), [0]);
  assert.deepEqual(run('5 % -1', null), [0]);
  assert.equal(multiply(1.5, 4), 6);
  assert.equal(divide(10, 4), 2.5);
  assert.equal(modulo(5.5, 2), 1);
  assert.equal(modulo(-5.5, 2), -1);
  assert.equal(modulo(5, 2.5), 1);
});

test('strings repeat and split as jq does', () => {
  assert.deepEqual(run('.[] * 3', ['a', 'ab', 'abc']), ['aaa', 'ababab', 'abcabcabc']);
  assert.deepEqual(run('3 * "ab"', null), ['ababab']);
  assert.deepEqual(run('"abc" * 0', null), ['']);
  assert.deepEqual(run('"abc" * 2.5', null), ['abcabc']);
  assert.deepEqual(run('"abc" * -1', null), [null]);
  assert.deepEqual(run('"abc" * -0.5', null), [null]);
  assert.deepEqual(run('"" * 1000000000', null), ['']);
  assert.deepEqual(run('"a, bc, def" / ", "', null), [['a', 'bc', 'def']]);
  assert.deepEqual(run('"abc" / ""', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"" / ","', null), [[]]);
  assert.deepEqual(run('"a" / "a"', null), [['', '']]);
  assert.deepEqual(run('"abc" / "x"', null), [['abc']]);
  assert.deepEqual(run('"a," / ","', null), [['a', '']]);
  assert.deepEqual(run('",a" / ","', null), [['', 'a']]);
});

test('a repeat past the limit is jq error, word for word', () => {
  assert.deepEqual(run('try (. * 1000000000) catch .', 'abc'), ['Repeat string result too long']);
});

test('objects merge deeply, the right side winning', () => {
  assert.deepEqual(runJ('.a * .b', { a: { k: { a: 1, b: 2 } }, b: { k: { a: 0, c: 3 } } }), ['{"k":{"a":0,"b":2,"c":3}}']);
  assert.deepEqual(runJ('.a * .b', { a: { a: { x: 1 }, b: 1 }, b: { a: null } }), ['{"a":null,"b":1}']);
  assert.equal(JSON.stringify(multiply({ x: [1, 2] }, { x: [3] })), '{"x":[3]}');
});

test('errors carry jq messages, letter for letter', () => {
  fails('1 / 0', null, 'number (1) and number (0) cannot be divided because the divisor is zero');
  fails('5 % 0', null, 'number (5) and number (0) cannot be divided (remainder) because the divisor is zero');
  fails('5 % 0.5', null, 'number (5) and number (0.5) cannot be divided (remainder) because the divisor is zero');
  fails('"a" * "b"', null, 'string ("a") and string ("b") cannot be multiplied');
  fails('null * 2', null, 'null (null) and number (2) cannot be multiplied');
  fails('. * 2', [1], 'array ([1]) and number (2) cannot be multiplied');
  fails('"a" / 2', null, 'string ("a") and number (2) cannot be divided');
  fails('"a" % 2', null, 'string ("a") and number (2) cannot be divided (remainder)');
});
