// L73-sub-gsub: sub and gsub over L70's matches, jq's frontier of partial results, the capture object as
// the replacement's input, and jq's argument errors in jq's order.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) =>
  assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('sub replaces the first match, gsub every match; the g flag makes sub global', () => {
  assert.deepEqual(run('sub("b"; "X")', 'abcabc'), ['aXcabc']);
  assert.deepEqual(run('gsub("b"; "X")', 'abcabc'), ['aXcaXc']);
  assert.deepEqual(run('sub("b"; "X"; "g")', 'abcabc'), ['aXcaXc']);
  assert.deepEqual(run('gsub("b"; "X"; "")', 'abcabc'), ['aXcaXc']);
  assert.deepEqual(run('sub("z"; "X")', 'abc'), ['abc']);
  assert.deepEqual(run('gsub("z"; "X")', 'abc'), ['abc']);
});

test('the replacement runs on the capture object: named captures only, nulls for absent groups', () => {
  assert.deepEqual(run('sub("(?<w>[a-z]+)"; .w + "!")', 'foo bar'), ['foo! bar']);
  assert.deepEqual(run('sub("(b)"; tojson)', 'abc'), ['a{}c']);
  assert.deepEqual(run('sub("(?:(?<x>a)|b)"; tojson)', 'b'), ['{"x":null}']);
  assert.deepEqual(run('sub("(?<x>a)(?<x>b)"; tojson)', 'ab'), ['{"x":"b"}']);
  assert.deepEqual(run('gsub("(?<c>.)"; .c + .c)', 'abc'), ['aabbcc']);
  fails('sub("b"; .)', 'abc', 'string ("a") and object ({}) cannot be added');
});

test('a replacement stream extends a frontier of partials, index by index', () => {
  assert.deepEqual(run('sub("b"; "x", "y")', 'abc'), ['axc', 'ayc']);
  assert.deepEqual(run('gsub("[ab]"; "x", "y")', 'ab'), ['xx', 'yy']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; .d, (.d + "!"))', 'a1b2'), ['a1b2', 'a1!b2!']);
  // a later match with fewer inserts leaves the extra partials untouched, not even the gap is added
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then ("x","y") else "z" end)', 'a1b2'), ['axbz', 'ay']);
  // a later match with more inserts starts the new partials from that match's gap
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then "z" else ("x","y") end)', 'a1b2c'), ['azbxc', 'byc']);
  // an empty insert stream drops the match (and its gap) from every partial, and past the last match
  // an empty frontier overall yields the input unchanged
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then "x" else empty end)', 'a1b2'), ['ax']);
  assert.deepEqual(run('gsub("(?<d>[0-9])"; if .d == "1" then empty else "y" end)', 'a1b2'), ['by']);
  assert.deepEqual(run('gsub("b"; empty)', 'ab'), ['ab']);
  assert.deepEqual(run('sub("a"; empty)', 'ab'), ['ab']);
});

test('empty matches advance one code point; offsets and slices count code points', () => {
  assert.deepEqual(run('gsub("x*"; "-")', 'abc'), ['-a-b-c-']);
  assert.deepEqual(run('gsub(""; "-")', 'abc'), ['-a-b-c-']);
  assert.deepEqual(run('gsub("a*"; "-")', 'aa'), ['--']);
  assert.deepEqual(run('gsub("b*"; "-")', 'ab'), ['-a--']);
  assert.deepEqual(run('gsub("l"; "L")', 'héllo'), ['héLLo']);
  assert.deepEqual(run('sub("😀"; "X")', 'a😀b'), ['aXb']);
});

test('the replacement is a filter in the caller scope, and concatenation is jq addition', () => {
  assert.deepEqual(run('. as $o | gsub("b"; $o)', 'abc'), ['aabcc']);
  assert.deepEqual(run('def r: .c + "!"; gsub("(?<c>.)"; r)', 'ab'), ['a!b!']);
  assert.deepEqual(run('sub("b"; "x" | ascii_upcase)', 'abc'), ['aXc']);
  assert.deepEqual(run('sub("b"; null)', 'abc'), ['ac']);
  fails('sub("b"; 5)', 'abc', 'string ("a") and number (5) cannot be added');
  fails('sub("b"; [1])', 'abc', 'string ("a") and array ([1]) cannot be added');
  fails('gsub("b"; error("boom"))', 'abc', 'boom');
  assert.deepEqual(run('sub("z"; error("boom"))', 'abc'), ['abc']);
});

test('the regex and flags arguments are value streams, flags varying fastest, pulled lazily', () => {
  assert.deepEqual(run('sub(("b","z"); "X")', 'abc'), ['aXc', 'abc']);
  assert.deepEqual(run('sub(("a","b"); "X"; ("", "g"))', 'aba'), ['Xba', 'XbX', 'aXa', 'aXa']);
  assert.deepEqual(run('sub("b"; "X"; ("", "i"))', 'Ab'), ['AX', 'AX']);
  fails('sub(error("e"); "x")', 123, 'e');
  fails('sub("b"; "x"; error("f"))', 123, 'f');
});

test('argument errors, in jq order: input, pattern, flags, then validity', () => {
  fails('sub("b"; "x")', 123, 'number (123) cannot be matched, as it is not a string');
  fails('sub(["b"]; "x")', 123, 'number (123) cannot be matched, as it is not a string');
  fails('sub(["b"]; "x")', 'abc', 'array (["b"]) is not a string');
  fails('sub(["b"]; "x"; null)', 'abc', 'array (["b"]) is not a string');
  fails('sub([] ; "x"; null)', 'abc', 'array ([]) is not a string');
  fails('sub(1; "x")', 'abc', 'number (1) is not a string');
  fails('sub("b"; "x"; 1)', 'abc', 'number (1) is not a string');
  fails('gsub("b"; "x"; 1)', 'abc', 'number (1) and string ("g") cannot be added');
  fails('sub("b"; "x"; "q")', 'abc', 'q is not a valid modifier string');
  assert.deepEqual(run('sub("b"; "x"; null)', 'abc'), ['axc']);
  assert.deepEqual(run('sub("B"; "X"; "i")', 'abc'), ['aXc']);
  assert.deepEqual(run('sub("b"; "X"; "p")', 'abcabc'), ['aXcabc']);
});
