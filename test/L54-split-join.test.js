// L54-split-join: split(s) on a plain string separator, and join(s) as jq-1.8.2 defines it in src/builtin.jq.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('split: pieces between non-overlapping occurrences', () => {
  assert.deepEqual(run('split(",")', 'a,b,c'), [['a', 'b', 'c']]);
  assert.deepEqual(run('split(",")', 'a,b,'), [['a', 'b', '']]);
  assert.deepEqual(run('split(",")', ',a'), [['', 'a']]);
  assert.deepEqual(run('split(",")', 'a,,b'), [['a', '', 'b']]);
  assert.deepEqual(run('split(",")', 'abc'), [['abc']]);
  assert.deepEqual(run('split("aa")', 'aaa'), [['', 'a']]);
  assert.deepEqual(run('split("aa")', 'aaaa'), [['', '', '']]);
  assert.deepEqual(run('split("aba")', 'ababa'), [['', 'ba']]);
  assert.deepEqual(run('split("abc")', 'abc'), [['', '']]);
  assert.deepEqual(run('split("abcd")', 'abc'), [['abc']]);
  assert.deepEqual(run('split(", ")', 'a, bc, def'), [['a', 'bc', 'def']]);
});

test('split: the empty separator splits into code points, the empty input into nothing', () => {
  assert.deepEqual(run('split("")', 'abc'), [['a', 'b', 'c']]);
  assert.deepEqual(run('split("")', 'a😀b'), [['a', '😀', 'b']]);
  assert.deepEqual(run('split(",")', ''), [[]]);
  assert.deepEqual(run('split("")', ''), [[]]);
});

test('split: one call per output of the argument, and the type error', () => {
  assert.deepEqual(run('split(",",";")', 'a,b'), [['a', 'b'], ['a,b']]);
  fails('split(1)', 'abc', 'split input and separator must be strings');
  fails('split(null)', 'abc', 'split input and separator must be strings');
  fails('split(",")', 1, 'split input and separator must be strings');
  fails('split(",")', ['a', 'b'], 'split input and separator must be strings');
  fails('split(",")', null, 'split input and separator must be strings');
  fails('split(",")', true, 'split input and separator must be strings');
});

test('join: strings, numbers and booleans, nulls as empty', () => {
  assert.deepEqual(run('join(",")', ['a', 'b']), ['a,b']);
  assert.deepEqual(run('join(",")', []), ['']);
  assert.deepEqual(run('join(",")', ['a']), ['a']);
  assert.deepEqual(run('join("")', ['a', 'b']), ['ab']);
  assert.deepEqual(run('join(",")', [1, 2]), ['1,2']);
  assert.deepEqual(run('join(",")', [1.5, 2]), ['1.5,2']);
  assert.deepEqual(run('join(",")', [0, -0]), ['0,-0']);
  assert.deepEqual(run('join(",")', [true]), ['true']);
  assert.deepEqual(run('join(",")', [null]), ['']);
  assert.deepEqual(run('join(",")', [null, 'a']), [',a']);
  assert.deepEqual(run('join(",")', ['a', null]), ['a,']);
  assert.deepEqual(run('join(",")', [null, null]), [',']);
  assert.deepEqual(run('join(",")', ['1', 2, true, false, 3.4]), ['1,2,true,false,3.4']);
  assert.deepEqual(run('join(",")', { b: 1, a: 2 }), ['1,2']);
  assert.deepEqual(run('join(null)', ['a', 'b']), ['ab']);
  assert.deepEqual(run('join(",",";")', ['a', 'b']), ['a,b', 'a;b']);
});

test('join: the separator is never used for one element', () => {
  assert.deepEqual(run('join(1)', ['a']), ['a']);
  fails('join(1)', ['a', 'b'], 'string ("a") and number (1) cannot be added');
});

test('join: arrays and objects are added, not stringified', () => {
  fails('join(",")', [['a'], 'b'], 'string ("") and array (["a"]) cannot be added');
  fails('join(",")', [{ a: 1 }], 'string ("") and object ({"a":1}) cannot be added');
  fails('join(",")', ['1', '2', { a: { b: { c: 33 } } }], 'string ("1,2,") and object ({"a":{"b":{"c":33}}}) cannot be added');
  fails('join(",")', ['1', '2', [3, 4, 5]], 'string ("1,2,") and array ([3,4,5]) cannot be added');
});

test('join: the input is iterated as .[] is', () => {
  fails('join(",")', 'abc', 'Cannot iterate over string ("abc")');
  fails('join(",")', 1, 'Cannot iterate over number (1)');
  fails('join(",")', null, 'Cannot iterate over null (null)');
  fails('join(",")', true, 'Cannot iterate over boolean (true)');
});

test('split and join round-trip', () => {
  assert.deepEqual(run('split(",") | join(";")', 'a,b,c'), ['a;b;c']);
  assert.deepEqual(run('join(",") | split(",")', ['a', 'b']), [['a', 'b']]);
});
