// L54-split-join: split(s) as jq's plain string split (the separator is literal, never a pattern), and join(s)
// as a fold over the input's `.[]` values with the separator added between them as jq's `+` adds it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('split on a literal separator', () => {
  assert.deepEqual(run('split(",")', 'a,b,,c'), [['a', 'b', '', 'c']]);
  assert.deepEqual(run('split(", ")', ', a,b, c, d, e,f, '), [['', 'a,b', 'c', 'd', 'e,f', '']]);
  assert.deepEqual(run('split(",")', 'a,'), [['a', '']]);
  assert.deepEqual(run('split(",")', ',a'), [['', 'a']]);
  assert.deepEqual(run('split("XX")', 'aXXbXXc'), [['a', 'b', 'c']]);
  assert.deepEqual(run('split("aa")', 'aaa'), [['', 'a']]);
  assert.deepEqual(run('split("abc")', 'ab'), [['ab']]);
  // The separator is a plain string: characters a pattern would read specially match themselves.
  assert.deepEqual(run('split(".")', 'a.b'), [['a', 'b']]);
  assert.deepEqual(run('split("[0-9]")', 'a1b2c'), [['a1b2c']]);
  assert.deepEqual(run('split("a+")', 'caaab'), [['caaab']]);
  assert.deepEqual(run('split("(b)")', 'a(b)c'), [['a', 'c']]);
});

test('split of an empty input, and on an empty separator', () => {
  assert.deepEqual(run('split(",")', ''), [[]]);
  assert.deepEqual(run('split("")', ''), [[]]);
  assert.deepEqual(run('split("")', 'abc'), [['a', 'b', 'c']]);
  // By code point: an astral character stays whole.
  assert.deepEqual(run('split("")', 'a😀b'), [['a', '😀', 'b']]);
  assert.deepEqual(run('split("😀")', '😀a😀'), [['', 'a', '']]);
});

test('split needs strings, with jq\'s one message for either side', () => {
  const message = 'split input and separator must be strings';
  fails('split(",")', 1, message);
  fails('split(",")', null, message);
  fails('split(",")', ['a,b'], message);
  fails('split(1)', 'abc', message);
  fails('split(null)', 'abc', message);
  fails('split(true)', 'abc', message);
});

test('join writes each element as jq writes it', () => {
  assert.deepEqual(run('join(",")', ['a', 'b', 'c', 'd']), ['a,b,c,d']);
  assert.deepEqual(run('join(",")', ['1', 2, true, false, 3.4]), ['1,2,true,false,3.4']);
  assert.deepEqual(run('join(",")', [1000, 1.5, -0, 0.1]), ['1000,1.5,-0,0.1']);
  assert.deepEqual(run('join(",")', []), ['']);
  assert.deepEqual(run('join(",")', [null]), ['']);
  assert.deepEqual(run('join(",")', [null, null, null]), [',,']);
  assert.deepEqual(run('join(",")', ['a', null]), ['a,']);
  assert.deepEqual(run('join(",")', [null, 'a']), [',a']);
  assert.deepEqual(run('join("")', ['a', 'b']), ['ab']);
  // An object input joins its values, as `.[]` walks them.
  assert.deepEqual(run('join(",")', { a: 'x', b: 'y' }), ['x,y']);
  assert.deepEqual(run('join(",")', {}), ['']);
});

test('join adds the separator as jq\'s + adds it', () => {
  assert.deepEqual(run('join(null)', ['a', 'b']), ['ab']);
  fails('join(1)', ['a', 'b'], 'string ("a") and number (1) cannot be added');
  fails('join(true)', ['a', 'b'], 'string ("a") and boolean (true) cannot be added');
  // An array or object separator, taken from the input so the filter needs no construction syntax.
  fails('.s as $s | .a | join($s)', { s: [], a: ['a', 'b'] }, 'string ("a") and array ([]) cannot be added');
  fails('.s as $s | .a | join($s)', { s: {}, a: ['a', 'b'] }, 'string ("a") and object ({}) cannot be added');
});

test('join cannot add an array or object element', () => {
  fails('join(",")', [{}], 'string ("") and object ({}) cannot be added');
  fails('join(",")', [[1]], 'string ("") and array ([1]) cannot be added');
  fails('join(",")', ['a', 'b', {}], 'string ("a,b,") and object ({}) cannot be added');
  fails('join(",")', ['', {}], 'string (",") and object ({}) cannot be added');
});

test('join on a value that cannot be iterated', () => {
  fails('join(",")', 1, 'Cannot iterate over number (1)');
  fails('join(",")', null, 'Cannot iterate over null (null)');
  fails('join(",")', 'x', 'Cannot iterate over string ("x")');
});
