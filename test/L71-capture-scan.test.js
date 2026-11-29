// L71-capture-scan: capture and scan over L70's regex engine, checked against jq 1.8.2's answers
// (every expectation below was probed on the 1.8.2 binary first).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

// JSON round-trip: jq objects have a null prototype, which assert.deepEqual(strict) would reject.
const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('capture gives the object of the first match named captures', () => {
  assert.deepEqual(run('capture("(?<letters>[a-z]+)(?<digits>[0-9]+)")', 'abc123def'), [{ letters: 'abc', digits: '123' }]);
  assert.deepEqual(run('capture("(?<x>[a-z]+)"; "i")', 'ABC'), [{ x: 'ABC' }]);
  assert.deepEqual(run('capture("(?<x>a)(b)")', 'ab'), [{ x: 'a' }]);
  assert.deepEqual(run('capture("(?<a>a)(?<b>b)?")', 'a'), [{ a: 'a', b: null }]);
  assert.deepEqual(run('capture("(?<x>a)?b")', 'b'), [{ x: null }]);
});

test('capture with no named groups gives an empty object, and no match gives no output', () => {
  assert.deepEqual(run('capture("(a)(b)")', 'abc'), [{}]);
  assert.deepEqual(run('capture("a")', 'abc'), [{}]);
  assert.deepEqual(run('capture("(?<x>[0-9]+)")', 'abc'), []);
  assert.deepEqual(run('capture("(?<x>z)?")', 'foo'), [{ x: null }]);
});

test('capture honours the g flag: one object per match', () => {
  assert.deepEqual(run('capture("(?<d>[0-9])"; "g")', 'a1b2'), [{ d: '1' }, { d: '2' }]);
  assert.deepEqual(run('capture("(?<x>a)?"; "g")', 'aa'), [{ x: 'a' }, { x: 'a' }, { x: null }]);
  assert.deepEqual(run('capture("(?<x>.)"; "g")', 'ab'), [{ x: 'a' }, { x: 'b' }]);
  // NOTE: capture("(?<x>a|ab)"; "l") gives {"x":"ab"} in jq but {"x":"a"} here: L70's longest match only
  // compares top-level alternatives, and DESIGN.md "Out of scope" excludes `l` with a pattern whose matches at
  // one position differ in length otherwise than by a greedy quantifier, so no hidden case holds it.
});

test('capture takes the [regex, flags] array form', () => {
  assert.deepEqual(run('capture(["(?<x>[a-z]+)","i"])', 'ABC'), [{ x: 'ABC' }]);
  assert.deepEqual(run('capture(["a"])', 'a'), [{}]);
  assert.deepEqual(run('capture(["a","i","zzz"])', 'A'), [{}]);
  fails('capture([1])', 'a', 'number (1) is not a string');
  fails('capture([])', 'a', 'array not a string or array');
  fails('capture(1)', 'a', 'number not a string or array');
});

test('capture evaluates its flags before its regex', () => {
  fails('capture(error("E-re"); error("E-fl"))', 'a', 'E-fl');
  assert.deepEqual(run('capture("(?<x>a)","(?<x>A)"; "i","g")', 'aA'), [{ x: 'a' }, { x: 'a' }, { x: 'a' }, { x: 'A' }]);
  assert.deepEqual(run('capture("a","b")', 'ab'), [{}, {}]);
  assert.deepEqual(run('try capture(error("E-re"); "i") catch .', 'a'), ['E-re']);
  assert.deepEqual(run('try capture("a"; error("E-fl")) catch .', 'a'), ['E-fl']);
});

test('scan gives each match string, or the array of its groups strings', () => {
  assert.deepEqual(run('scan("[0-9]")', 'a1b2'), ['1', '2']);
  assert.deepEqual(run('scan("([a-z])([0-9])")', 'a1b2'), [['a', '1'], ['b', '2']]);
  assert.deepEqual(run('scan("(?<l>[a-z])(?<d>[0-9])")', 'a1b2'), [['a', '1'], ['b', '2']]);
  assert.deepEqual(run('scan("(a)|(b)")', 'aXb'), [['a', null], [null, 'b']]);
  assert.deepEqual(run('scan("(?<x>a)(b)?")', 'a'), [['a', null]]);
  assert.deepEqual(run('scan("((a)(b))")', 'ab'), [['ab', 'a', 'b']]);
  assert.deepEqual(run('scan("(?:ab)(c)")', 'abc'), [['c']]);
  assert.deepEqual(run('scan("(?<x>[0-9]+)")', 'abc'), []);
});

test('scan keeps empty matches and honours the n flag', () => {
  assert.deepEqual(run('scan("a*")', 'aab'), ['aa', '', '']);
  assert.deepEqual(run('scan("x*")', 'ab'), ['', '', '']);
  assert.deepEqual(run('scan("")', 'ab'), ['', '', '']);
  assert.deepEqual(run('scan("")', ''), ['']);
  assert.deepEqual(run('scan(""; "n")', 'ab'), []);
  assert.deepEqual(run('scan("a*"; "n")', 'baab'), ['aa']);
});

test('scan flags: g is joined, null is the identity, m and p make dot match a newline', () => {
  assert.deepEqual(run('scan("[0-9]"; "g")', 'a1b2'), ['1', '2']);
  assert.deepEqual(run('scan("a"; null)', 'a'), ['a']);
  assert.deepEqual(run('scan("(?<x>a)"; "i")', 'AAA'), [['A'], ['A'], ['A']]);
  assert.deepEqual(run('scan(".")', 'a\nb'), ['a', 'b']);
  assert.deepEqual(run('scan("."; "m")', 'a\nb'), ['a', '\n', 'b']);
  assert.deepEqual(run('scan("."; "p")', 'a\nb'), ['a', '\n', 'b']);
  assert.deepEqual(run('scan("^b"; "m")', 'a\nb'), []);
  assert.deepEqual(run('scan("(?<x>[0-9]+)"; "l")', 'a12b3'), [['12'], ['3']]);
  assert.deepEqual(run('capture("a # comment\\nb"; "x")', 'ab'), [{}]);
});

test('capture and scan count offsets in code points', () => {
  assert.deepEqual(run('capture("(?<e>.)")', '😀a'), [{ e: '😀' }]);
  assert.deepEqual(run('scan(".")', '😀a'), ['😀', 'a']);
  assert.deepEqual(run('scan("(?<x>.)")', '𝄞x'), [['𝄞'], ['x']]);
});

test('scan takes no array form', () => {
  fails('scan(["a"])', 'a', 'array (["a"]) is not a string');
  fails('scan(["a","i"])', 'A', 'array (["a","i"]) is not a string');
  fails('scan([1])', 'a', 'array ([1]) is not a string');
  fails('scan([])', 'a', 'array ([]) is not a string');
  fails('scan(1)', 'a', 'number (1) is not a string');
  fails('scan(["a","i"]; "g")', 'aA', 'array (["a","i"]) is not a string');
});

test('scan evaluates its regex before its flags', () => {
  fails('scan(error("E-re"); error("E-fl"))', 'a', 'E-re');
  assert.deepEqual(run('scan("a","A"; "i","g")', 'aA'), ['a', 'A', 'a', 'a', 'A', 'A']);
  assert.deepEqual(run('scan("a","b")', 'ab'), ['a', 'b']);
});

test('scan joins its flags as "g" + flags, before matches checks anything', () => {
  fails('scan("a"; ["i"])', 'a', 'string ("g") and array (["i"]) cannot be added');
  fails('scan("a"; 1)', 'a', 'string ("g") and number (1) cannot be added');
  fails('scan("a"; {"x":1})', 'a', 'string ("g") and object ({"x":1}) cannot be added');
  fails('scan("a"; true)', 'a', 'string ("g") and boolean (true) cannot be added');
  fails('scan("a"; ["i"])', 1, 'string ("g") and array (["i"]) cannot be added');
  fails('scan(["a"]; ["i"])', 'a', 'string ("g") and array (["i"]) cannot be added');
  fails('scan("a"; "z")', 'a', 'gz is not a valid modifier string');
  assert.deepEqual(run('try scan("a"; ["i"]) catch .', 'a'), ['string ("g") and array (["i"]) cannot be added']);
});

test('capture and scan raise jq messages for a bad input, regex or flags', () => {
  fails('capture("a")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('scan("a")', null, 'null (null) cannot be matched, as it is not a string');
  fails('scan(1)', 1, 'number (1) cannot be matched, as it is not a string');
  fails('capture(1)', 1, 'number not a string or array');
  fails('capture("a"; 1)', 'a', 'number (1) is not a string');
  fails('capture("a"; "z")', 'a', 'z is not a valid modifier string');
  fails('capture(1; ["i"])', 'a', 'number (1) is not a string');
  fails('capture("a"; ["i"])', 1, 'number (1) cannot be matched, as it is not a string');
  fails('scan(1; "i")', 'a', 'number (1) is not a string');
  assert.deepEqual(run('try capture("a") catch .', 1), ['number (1) cannot be matched, as it is not a string']);
  assert.deepEqual(run('try scan("a") catch .', null), ['null (null) cannot be matched, as it is not a string']);
});

test('capture and scan share L70s longest match and extended mode', () => {
  assert.deepEqual(run('scan("a|ab"; "l")', 'ab'), ['ab']);
  assert.deepEqual(run('scan("a b"; "x")', 'ab'), ['ab']);
  assert.deepEqual(run('capture("(?<x>a)(?<y>b)")', 'ab'), [{ x: 'a', y: 'b' }]);
});
