import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('splits on a plain separator, keeping empty pieces at both ends', () => {
  assert.deepEqual(run('"aXbXc" | split("X"; null)', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"aXbX" | split("X"; null)', null), [['a', 'b', '']]);
  assert.deepEqual(run('"XaXb" | split("X"; null)', null), [['', 'a', 'b']]);
  assert.deepEqual(run('"aXXb" | split("X"; null)', null), [['a', '', 'b']]);
  assert.deepEqual(run('"a,b,c" | split(","; null)', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"a" | split(","; null)', null), [['a']]);
  assert.deepEqual(run('"" | split("X"; null)', null), [['']]);
});

test('an empty separator splits into code points, one per character', () => {
  assert.deepEqual(run('"abc" | split(""; null)', null), [['', 'a', 'b', 'c', '']]);
  assert.deepEqual(run('"" | split(""; null)', null), [['', '']]);
  assert.deepEqual(run('"a😀b" | split(""; null)', null), [['', 'a', '😀', '', '', '', 'b', '']]);
  assert.deepEqual(run('"aéb" | split(""; null)', null), [['', 'a', 'é', '', 'b', '']]);
  assert.deepEqual(run('"a€b" | split(""; null)', null), [['', 'a', '€', '', '', 'b', '']]);
});

test('empty matches cut and resume one byte past the match', () => {
  assert.deepEqual(run('"aaa" | split("a*"; null)', null), [['', '', '']]);
  assert.deepEqual(run('"b" | split("a*"; null)', null), [['', 'b', '']]);
  assert.deepEqual(run('"ab" | split("x*"; null)', null), [['', 'a', 'b', '']]);
  assert.deepEqual(run('"éaa" | split("a*"; null)', null), [['', 'é', '', '', '']]);
  assert.deepEqual(run('"aab" | split("a|aa"; null)', null), [['', '', 'b']]);
  assert.deepEqual(run('"ab" | split("(?=b)"; null)', null), [['a', 'b']]);
  assert.deepEqual(run('"ab" | split("(?<=a)"; null)', null), [['a', 'b']]);
});

test('capture groups in the separator are dropped, not kept', () => {
  assert.deepEqual(run('"a1b2c" | split("([0-9])"; null)', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"a1b2c" | split("[0-9]"; null)', null), [['a', 'b', 'c']]);
  assert.deepEqual(run('"abc" | split("(?<x>b)"; null)', null), [['a', 'c']]);
  assert.deepEqual(run('"aa" | split("(a)\\\\1"; null)', null), [['', '']]);
  assert.deepEqual(run('"a1b22c333" | split("\\\\d+"; null)', null), [['a', 'b', 'c', '']]);
  assert.deepEqual(run('"hello world" | split("\\\\s+"; null)', null), [['hello', 'world']]);
});

test('flags: case, dotall, longest, ignore-empty and extended', () => {
  assert.deepEqual(run('"aXb" | split("x"; "i")', null), [['a', 'b']]);
  assert.deepEqual(run('"abc" | split("b"; "g")', null), [['a', 'c']]);
  assert.deepEqual(run('"a\\nb" | split("."; "m")', null), [['', '', '', '']]);
  assert.deepEqual(run('"a\\nb" | split("."; "s")', null), [['', '\n', '']]);
  assert.deepEqual(run('"a\\nb" | split("."; "p")', null), [['', '', '', '']]);
  assert.deepEqual(run('"aab" | split("a|aa"; "l")', null), [['', 'b']]);
  assert.deepEqual(run('"aXbc" | split("bc|a"; "l")', null), [['aX', '']]);
  assert.deepEqual(run('"abc" | split(""; "n")', null), [['abc']]);
  assert.deepEqual(run('"aaa" | split("a*"; "n")', null), [['', '']]);
  assert.deepEqual(run('"ab" | split("x*"; "n")', null), [['ab']]);
  assert.deepEqual(run('"a b" | split("a b"; "x")', null), [['a b']]);
  assert.deepEqual(run('"a#b" | split("a#b"; "x")', null), [['', '#b']]);
});

test('anchors: $ before a trailing newline, ^ and $ as line anchors', () => {
  assert.deepEqual(run('"a\\nb\\n" | split("$"; null)', null), [['a\nb', '\n', '']]);
  assert.deepEqual(run('"a\\n" | split("$"; null)', null), [['a', '\n', '']]);
  assert.deepEqual(run('"a\\n\\n" | split("$"; null)', null), [['a\n', '\n', '']]);
  assert.deepEqual(run('"a\\nb\\nc" | split("$"; null)', null), [['a\nb\nc', '']]);
  assert.deepEqual(run('"abc\\n" | split("c$"; null)', null), [['ab', '\n']]);
  assert.deepEqual(run('"a" | split("$"; null)', null), [['a', '']]);
  assert.deepEqual(run('"a" | split("^"; null)', null), [['', 'a']]);
  assert.deepEqual(run('"a\\nb\\n" | split("(?m:^)"; null)', null), [['', 'a\n', 'b\n']]);
  assert.deepEqual(run('"a\\nb\\n" | split("(?m:$)"; null)', null), [['a', '\nb', '\n', '']]);
  assert.deepEqual(run('"a\\nb\\n" | split("(?-m:$)"; null)', null), [['a\nb', '\n', '']]);
  assert.deepEqual(run('"a\\nb\\n" | split("(?ms:$)"; null)', null), [['a', '\nb', '\n', '']]);
  assert.deepEqual(run('"a$b" | split("[$]"; null)', null), [['a', 'b']]);
  assert.deepEqual(run('"a$b" | split("\\\\$"; null)', null), [['a', 'b']]);
  assert.deepEqual(run('"ab" | split("a(?#$)b"; null)', null), [['', '']]);
});

test('splits streams the pieces, one per output', () => {
  assert.deepEqual(run('"a,b" | splits(","; null)', null), ['a', 'b']);
  assert.deepEqual(run('"a,b" | splits(",")', null), ['a', 'b']);
  assert.deepEqual(run('"" | splits(",")', null), ['']);
  assert.deepEqual(run('"abc" | splits("")', null), ['', 'a', 'b', 'c', '']);
  assert.deepEqual(run('"aaa" | splits("a*"; null)', null), ['', '', '']);
  assert.deepEqual(run('"aXbYc" | splits(("X","Y"))', null), ['a', 'bYc', 'aXb', 'c']);
});

test('a regex or flags argument that yields several values runs once per combination', () => {
  assert.deepEqual(run('"aXbYc" | split(("X","Y"); null)', null), [['a', 'bYc'], ['aXb', 'c']]);
  assert.deepEqual(run('"aXbYc" | split(("X","Y"); ("i","g"))', null),
    [['a', 'bYc'], ['a', 'bYc'], ['aXb', 'c'], ['aXb', 'c']]);
  assert.deepEqual(run('"AXBXC" | split("x"; ("i","g"))', null), [['A', 'B', 'C'], ['AXBXC']]);
});

test('argument errors are raised before the split, regex first', () => {
  assert.deepEqual(run('"a" | try split(error("re"); error("fl")) catch .', null), ['re']);
  assert.deepEqual(run('1 | try split(error("re"); null) catch .', null), ['re']);
  assert.deepEqual(run('"a" | try splits(error("re")) catch .', null), ['re']);
  assert.deepEqual(run('"a" | try split(1; error("fl")) catch .', null), ['fl']);
});

test('type errors use jq messages', () => {
  assert.throws(() => run('1 | split(","; null)', null),
    (e) => e.name === 'JqError' && e.value === 'number (1) cannot be matched, as it is not a string');
  assert.throws(() => run('"a" | split(1; null)', null),
    (e) => e.name === 'JqError' && e.value === 'number (1) is not a string');
  assert.throws(() => run('"a" | split(","; 1)', null),
    (e) => e.name === 'JqError' && e.value === 'number (1) and string ("g") cannot be added');
  assert.throws(() => run('"a" | split(","; "z")', null),
    (e) => e.name === 'JqError' && e.value === 'zg is not a valid modifier string');
  assert.throws(() => run('"a,b" | splits([",", null])', null),
    (e) => e.name === 'JqError' && e.value === 'array ([",",null]) is not a string');
  assert.deepEqual(run('1 | try split(1; "z") catch .', null),
    ['number (1) cannot be matched, as it is not a string']);
  assert.deepEqual(run('"a" | try split(1; "z") catch .', null), ['number (1) is not a string']);
  assert.deepEqual(run('"a" | try split("(" ; "z") catch .', null), ['zg is not a valid modifier string']);
});

test('an invalid pattern raises a regex failure', () => {
  assert.throws(() => run('"a" | split("(" ; null)', null),
    (e) => e.name === 'JqError' && typeof e.value === 'string' && e.value.startsWith('Regex failure: '));
});
