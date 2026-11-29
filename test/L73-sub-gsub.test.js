// L73-sub-gsub: sub and gsub with two and three arguments, the replacement run on the object of the match's
// named captures, a replacement that yields a stream, jq's flags and messages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('sub replaces the first match, gsub every match', () => {
  assert.deepEqual(run('sub("b"; "X")', 'abc'), ['aXc']);
  assert.deepEqual(run('sub("a"; "X")', 'aaa'), ['Xaa']);
  assert.deepEqual(run('gsub("a"; "X")', 'aaa'), ['XXX']);
  assert.deepEqual(run('gsub("aa"; "X")', 'aaa'), ['Xa']);
  assert.deepEqual(run('sub("z"; "X")', 'abc'), ['abc']);
  assert.deepEqual(run('gsub("z"; "X")', 'abc'), ['abc']);
  assert.deepEqual(run('sub("(a)(b)"; "X")', 'ab'), ['X']);
  assert.deepEqual(run('sub("b"; null)', 'abc'), ['ac']);
  assert.deepEqual(run('sub("a"; "X"; "g")', 'aaa'), ['XXX']);
  assert.deepEqual(run('sub("b"; "X"; "g")', 'abc'), ['aXc']);
});

test('the replacement runs on the object of named captures', () => {
  assert.deepEqual(run('sub("(?<n>[0-9]+)"; "N=\\(.n)")', 'abc123def'), ['abcN=123def']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; "\\(.d)-")', 'a1b2'), ['a1-b2-']);
  assert.deepEqual(run('sub("(?<y>[0-9]+)-(?<m>[0-9]+)-(?<d>[0-9]+)"; "\\(.d)/\\(.m)/\\(.y)")', '2026-11-29'), ['29/11/2026']);
  assert.deepEqual(run('sub("(?<x>a)(?<y>b)"; "\\(.y)\\(.x)")', 'ab'), ['ba']);
  assert.deepEqual(run('gsub("(?<w>[a-z]+)"; .w | ascii_upcase)', 'hello world'), ['HELLO WORLD']);
  assert.deepEqual(run('sub("(?<n>b)(?<n>c)"; .n)', 'abc'), ['ac']);
  assert.deepEqual(run('sub("1"; if . == {} then "Q" else "R" end)', 'a1'), ['aQ']);
  assert.deepEqual(run('sub("(?<a>x)?y"; "A=\\(.a)")', 'xy'), ['A=x']);
  assert.deepEqual(run('sub("(?<a>x)?y"; "A=\\(.a)")', 'y'), ['A=null']);
});

test('a replacement stream gives one result per output, by index across the matches', () => {
  assert.deepEqual(run('gsub("[0-9]"; ("X", "Y"))', 'a1b2'), ['aXbX', 'aYbY']);
  assert.deepEqual(run('sub("[0-9]"; ("X", "Y"))', 'a1b2'), ['aXb2', 'aYb2']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then "X" else ("Y", "Z") end)', 'a1b2'), ['aXbY', 'bZ']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then ("X", "W") else "Y" end)', 'a1b2'), ['aXbY', 'aW']);
  assert.deepEqual(run('sub("z"; ("X", "Y"))', 'abc'), ['abc']);
});

test('a replacement with no output leaves the input unchanged, swallowing the match', () => {
  assert.deepEqual(run('sub("[0-9]"; empty)', 'a1b2'), ['a1b2']);
  assert.deepEqual(run('gsub("[0-9]"; empty)', 'a1b2'), ['a1b2']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then "X" else empty end)', 'a1b2'), ['aX']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "2" then "X" else empty end)', 'a1b2'), ['bX']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "2" then "X" else empty end)', 'a1b2c3'), ['bX']);
});

test('empty matches replace at every position', () => {
  assert.deepEqual(run('sub(""; "X")', 'aaa'), ['Xaaa']);
  assert.deepEqual(run('gsub(""; "X")', 'aaa'), ['XaXaXaX']);
  assert.deepEqual(run('gsub(""; "X")', ''), ['X']);
  assert.deepEqual(run('sub(""; "X")', ''), ['X']);
  assert.deepEqual(run('gsub("a*"; "X")', 'baab'), ['XbXXbX']);
  assert.deepEqual(run('sub("a*"; "X")', 'baab'), ['Xbaab']);
});

test('flags: i x n m p s l and null', () => {
  assert.deepEqual(run('sub("a"; "X"; "i")', 'AAA'), ['XAA']);
  assert.deepEqual(run('gsub("a"; "X"; "i")', 'AaA'), ['XXX']);
  assert.deepEqual(run('sub("a X b"; "Y"; "x")', 'aXb'), ['Y']);
  assert.deepEqual(run('sub("a b"; "X"; "x")', 'a b'), ['a b']);
  assert.deepEqual(run('gsub("a*"; "X"; "n")', 'baab'), ['bXb']);
  assert.deepEqual(run('gsub("a*"; "X"; "n")', 'aaa'), ['X']);
  assert.deepEqual(run('sub("a*"; "X"; "n")', 'baab'), ['bXb']);
  assert.deepEqual(run('sub("a.b"; "Y"; "m")', 'a\nb'), ['Y']);
  assert.deepEqual(run('sub("a.b"; "Y"; "p")', 'a\nb'), ['Y']);
  assert.deepEqual(run('sub("a.b"; "Y"; "s")', 'a\nb'), ['a\nb']);
  assert.deepEqual(run('sub("a.b"; "Y")', 'a\nb'), ['a\nb']);
  assert.deepEqual(run('gsub("a|aa"; "X"; "l")', 'aaa'), ['XX']);
  assert.deepEqual(run('sub("a|aa"; "X"; "l")', 'aaa'), ['Xa']);
  assert.deepEqual(run('sub("a+|aab"; "X"; "l")', 'aab'), ['X']);
  assert.deepEqual(run('gsub("a+|aab"; "X"; "l")', 'aab'), ['X']);
  assert.deepEqual(run('sub("a.b"; "Y"; "mi")', 'aXb'), ['Y']);
  assert.deepEqual(run('sub("b"; "X"; null)', 'abc'), ['aXc']);
  assert.deepEqual(run('gsub("b"; "X"; null)', 'abc'), ['aXc']);
});

test('anchors: ^ and $ hold the whole text, $ also before a final newline', () => {
  assert.deepEqual(run('sub("b$"; "X")', 'ab\n'), ['aX\n']);
  assert.deepEqual(run('sub("b$"; "X")', 'ab'), ['aX']);
  assert.deepEqual(run('sub("b$"; "X")', 'ab\n\n'), ['ab\n\n']);
  assert.deepEqual(run('sub("b$"; "X")', 'ab\ncd'), ['ab\ncd']);
  assert.deepEqual(run('sub("^b"; "X")', 'a\nb'), ['a\nb']);
  assert.deepEqual(run('sub("a$"; "X")', 'a\nb'), ['a\nb']);
  assert.deepEqual(run('sub("a+$"; "X")', 'aab'), ['aab']);
  assert.deepEqual(run('sub("b$"; "X")', 'aab\n'), ['aaX\n']);
  assert.deepEqual(run('sub("[$]"; "X")', 'a$b'), ['aXb']);
  assert.deepEqual(run('sub("a\\\\$"; "X")', 'a$b'), ['Xb']);
  assert.deepEqual(run('sub("\\\\$"; "X")', 'a$b'), ['aXb']);
});

test('offsets count code points', () => {
  assert.deepEqual(run('sub("b"; "X")', '😀a😀b'), ['😀a😀X']);
  assert.deepEqual(run('gsub("😀"; "X")', '😀😀'), ['XX']);
  assert.deepEqual(run('sub("a"; "X")', '😀a'), ['😀X']);
  assert.deepEqual(run('sub("(?<e>😀)"; "\\(.e)!")', 'a😀b'), ['a😀!b']);
});

test('argument streams: the regex outermost, the flags innermost', () => {
  assert.deepEqual(run('sub(("a", "b"); "X"; ("", "i"))', 'AB'), ['AB', 'XB', 'AB', 'AX']);
  assert.deepEqual(run('sub(empty; "X")', 'ab'), []);
  assert.deepEqual(run('sub("a"; "X"; empty)', 'ab'), []);
  assert.deepEqual(run('sub("a"; ("X", "Y"))', 'ab'), ['Xb', 'Yb']);
});

test('errors carry jq’s messages', () => {
  fails('sub("a"; "X")', 1, 'number (1) cannot be matched, as it is not a string');
  fails('sub("a"; "X")', null, 'null (null) cannot be matched, as it is not a string');
  fails('sub(1; "X")', 'a', 'number (1) is not a string');
  fails('sub(["b"]; "X")', 'abc', 'array (["b"]) is not a string');
  fails('sub("a"; "X"; "q")', 'a', 'q is not a valid modifier string');
  fails('sub("a"; "X"; "gq")', 'a', 'gq is not a valid modifier string');
  fails('gsub("a"; "X"; "q")', 'a', 'qg is not a valid modifier string');
  fails('sub("a"; "X"; 1)', 'ab', 'number (1) is not a string');
  fails('sub("a"; "X"; ["i"])', 'ab', 'array (["i"]) is not a string');
  fails('gsub("a"; "X"; 1)', 'ab', 'number (1) and string ("g") cannot be added');
  fails('gsub("a"; "X"; ["i"])', 'ab', 'array (["i"]) and string ("g") cannot be added');
  fails('sub("a"; 1)', 'a', 'string ("") and number (1) cannot be added');
  fails('gsub("[0-9]"; .)', 'a1b2', 'string ("a") and object ({}) cannot be added');
  fails('sub("(?<n>[0-9]+)"; .)', 'abc123def', 'string ("abc") and object ({"n":"123"}) cannot be added');
  fails('sub("b"; .)', 'abc', 'string ("a") and object ({}) cannot be added');
  fails('sub("(?<a>x)?y"; .)', 'ay', 'string ("a") and object ({"a":null}) cannot be added');
  assert.deepEqual(run('try sub("a"; "X") catch .', 1), ['number (1) cannot be matched, as it is not a string']);
  assert.deepEqual(run('try sub("a"; "X"; "q") catch .', 'a'), ['q is not a valid modifier string']);
});
