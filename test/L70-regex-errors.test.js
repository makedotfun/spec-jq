// L70-regex: the error messages of test and match, in jq's own order, against jq-1.8.2's answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) =>
  assert.throws(
    () => run(filter, input),
    (e) => e.name === 'JqError' && e.value === value,
  );

test('a non-string input cannot be matched', () => {
  fails('test("a")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('match("a")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test("a")', null, 'null (null) cannot be matched, as it is not a string');
  fails('test("a")', [1], 'array ([1]) cannot be matched, as it is not a string');
  assert.deepEqual(run('try test("a") catch .', 1), ['number (1) cannot be matched, as it is not a string']);
});

test('the one-argument forms take a string or an array, and check it before the input', () => {
  fails('test(1)', 'a', 'number not a string or array');
  fails('test(null)', 'a', 'null not a string or array');
  fails('match(1)', 'a', 'number not a string or array');
  fails('test([])', 'a', 'array not a string or array');
  fails('test([])', 1, 'array not a string or array');
  fails('test(1)', 1, 'number not a string or array');
  fails('test([1])', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test(["a"])', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test(["a", 1])', 1, 'number (1) cannot be matched, as it is not a string');
});

test('an array regex unpacks to a pattern and a flags string', () => {
  fails('test([1])', 'a', 'number (1) is not a string');
  fails('test(["a", 1])', 'a', 'number (1) is not a string');
  fails('test([[]])', 'a', 'array ([]) is not a string');
  fails('test(["a", ["i"]])', 'a', 'array (["i"]) is not a string');
});

test('the two-argument forms check the input first, then the regex, then the flags', () => {
  fails('test(1; "i")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test("a"; 2)', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test("a"; "z")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('test(1; 2)', 'a', 'number (1) is not a string');
  fails('test("a"; 2)', 'a', 'number (2) is not a string');
  fails('test("a"; ["i"])', 'a', 'array (["i"]) is not a string');
  fails('test(["a"]; "i")', 'A', 'array (["a"]) is not a string');
});

test('a flags string holds only g i l m n p s x', () => {
  fails('test("b"; "z")', 'a', 'z is not a valid modifier string');
  fails('test("b"; "iz")', 'a', 'iz is not a valid modifier string');
  fails('test("b"; "ziz")', 'a', 'ziz is not a valid modifier string');
  fails('test("a"; "x ")', 'a', 'x  is not a valid modifier string');
  fails('test("["; "z")', 'a', 'z is not a valid modifier string');
  assert.deepEqual(run('test("a"; "ii")', 'a'), [true]);
  assert.deepEqual(run('test("a"; "")', 'a'), [true]);
  assert.deepEqual(run('test("a"; "gilmnpsx")', 'a'), [true]);
});

test('a pattern jq refuses to compile fails as a regex failure', () => {
  fails('test("a{2,1}")', 'aa', 'Regex failure: upper is smaller than lower in repeat range');
  fails('test("[")', 'a', 'Regex failure: premature end of char-class');
  fails('test("(a")', 'a', 'Regex failure: premature end of pattern');
  fails('test("a)")', 'a', 'Regex failure: unmatched close parenthesis');
  fails('test("[z-a]")', 'a', 'Regex failure: invalid character class range');
  fails(String.raw`test("(a)\\1")`, 'aa', 'Regex failure: backreference not supported');
  fails('test("(?i)a")', 'a', 'Regex failure: undefined group option');
  fails('test("(?P<n>a)")', 'a', 'Regex failure: undefined group option');
});
