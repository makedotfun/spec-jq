// L70-regex: test and match over jq's regex subset, against jq-1.8.2's answers (every value below was read off
// the reference binary before the leaf was written). The jq programs are written with String.raw, so the text
// between the backticks is the program itself: a regex `\d` in jq source is `\\d` there.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const cap = (offset, length, string, name = null) => ({ offset, length, string, name });
const noCap = (name = null) => ({ offset: -1, length: 0, string: null, name });
const obj = (offset, length, string, captures = []) => ({ offset, length, string, captures });

test('test answers whether the pattern matches anywhere', () => {
  assert.deepEqual(run('test("b")', 'abc'), [true]);
  assert.deepEqual(run('test("z")', 'abc'), [false]);
  assert.deepEqual(run('test("b"; "i")', 'ABC'), [true]);
  assert.deepEqual(run('test("a"; null)', 'a'), [true]);
  assert.deepEqual(run('test("")', 'a'), [true]);
  assert.deepEqual(run('test("a"; "g")', 'a'), [true]);
  assert.deepEqual(run(String.raw`test("\\d")`, 'a1'), [true]);
  assert.deepEqual(run(String.raw`test("\\w+")`, 'a_b'), [true]);
  assert.deepEqual(run(String.raw`test("\\s")`, 'a b'), [true]);
  assert.deepEqual(run(String.raw`test("\\b")`, 'ab'), [true]);
  assert.deepEqual(run(String.raw`test("a\\b")`, 'ab'), [false]);
  assert.deepEqual(run('test("a{2}")', 'abc'), [false]);
  assert.deepEqual(run('test("a{2}")', 'aa'), [true]);
  assert.deepEqual(run(String.raw`test("\\x41")`, 'A'), [true]);
  assert.deepEqual(run(String.raw`test("a\\.c")`, 'a.c'), [true]);
});

test('the one-argument forms take a [regex, flags] array', () => {
  assert.deepEqual(run('test(["a"])', 'a'), [true]);
  assert.deepEqual(run('test(["b"])', 'a'), [false]);
  assert.deepEqual(run('test(["a", "i"])', 'A'), [true]);
  assert.deepEqual(run('test(["a", "i", "x"])', 'A'), [true]);
  assert.deepEqual(run('match(["a"])', 'a'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match(["a", "i"])', 'A'), [obj(0, 1, 'A')]);
});

test('match gives the span in code points and the captures', () => {
  assert.deepEqual(run('match("a.b")', 'aXb'), [obj(0, 3, 'aXb')]);
  assert.deepEqual(run('match("(a)|(b)")', 'abc'), [obj(0, 1, 'a', [cap(0, 1, 'a'), noCap()])]);
  assert.deepEqual(run('match("(?<letter>a)")', 'abc'), [obj(0, 1, 'a', [cap(0, 1, 'a', 'letter')])]);
  assert.deepEqual(run('match("(?:a)(b)")', 'abc'), [obj(0, 2, 'ab', [cap(1, 1, 'b')])]);
  assert.deepEqual(run('match("(a)(b)|(a)")', 'ab'), [
    obj(0, 2, 'ab', [cap(0, 1, 'a'), cap(1, 1, 'b'), noCap()]),
  ]);
  assert.deepEqual(run('match("(a)(b)?")', 'ac'), [obj(0, 1, 'a', [cap(0, 1, 'a'), noCap()])]);
  assert.deepEqual(run('match("(?<first>a)(?<second>b)?")', 'a'), [
    obj(0, 1, 'a', [cap(0, 1, 'a', 'first'), noCap('second')]),
  ]);
  assert.deepEqual(run(String.raw`match("(?<d>\\d)"; "g")`, 'a1b2'), [
    obj(1, 1, '1', [cap(1, 1, '1', 'd')]),
    obj(3, 1, '2', [cap(3, 1, '2', 'd')]),
  ]);
  assert.deepEqual(run('match("(a)(b)")', 'aab'), [obj(1, 2, 'ab', [cap(1, 1, 'a'), cap(2, 1, 'b')])]);
});

test('a group that matches empty takes part; one that never runs does not', () => {
  assert.deepEqual(run('match("(a?)")', 'b'), [obj(0, 0, '', [cap(0, 0, '')])]);
  assert.deepEqual(run('match("(a)?")', 'b'), [obj(0, 0, '', [noCap()])]);
  assert.deepEqual(run('match("((a)?)")', 'b'), [obj(0, 0, '', [cap(0, 0, ''), noCap()])]);
  assert.deepEqual(run('match("(a?)(b)?")', 'b'), [obj(0, 1, 'b', [cap(0, 0, ''), cap(0, 1, 'b')])]);
  assert.deepEqual(run('match("(a){0}")', 'a'), [obj(0, 0, '', [noCap()])]);
  assert.deepEqual(run('match("(a){2}")', 'aa'), [obj(0, 2, 'aa', [cap(1, 1, 'a')])]);
  assert.deepEqual(run('match("(a?)*")', 'b'), [obj(0, 0, '', [cap(0, 0, '')])]);
  assert.deepEqual(run('match("(a?)*")', 'aa'), [obj(0, 2, 'aa', [cap(2, 0, '')])]);
  assert.deepEqual(run('match("(a?){2}")', 'b'), [obj(0, 0, '', [cap(0, 0, '')])]);
  assert.deepEqual(run('match("(x|y)*")', 'abc'), [obj(0, 0, '', [noCap()])]);
});

test('quantifiers are greedy unless lazy, and stack', () => {
  assert.deepEqual(run('match("a+")', 'aaa'), [obj(0, 3, 'aaa')]);
  assert.deepEqual(run('match("a+?")', 'aaa'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("a*")', 'b'), [obj(0, 0, '')]);
  assert.deepEqual(run('match("a??")', 'aa'), [obj(0, 0, '')]);
  assert.deepEqual(run('match("a{1,2}")', 'aaa'), [obj(0, 2, 'aa')]);
  assert.deepEqual(run('match("a{1,2}?")', 'aaa'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("(a+)(a+)")', 'aab'), [obj(0, 2, 'aa', [cap(0, 1, 'a'), cap(1, 1, 'a')])]);
  assert.deepEqual(run('match("(a+)(a+)"; "l")', 'aaa'), [
    obj(0, 3, 'aaa', [cap(0, 2, 'aa'), cap(2, 1, 'a')]),
  ]);
  assert.deepEqual(run('match("(a*?)(a*?)"; "l")', 'aa'), [
    obj(0, 2, 'aa', [cap(0, 0, ''), cap(0, 2, 'aa')]),
  ]);
  assert.deepEqual(run('match("(a+)+")', 'aab'), [obj(0, 2, 'aa', [cap(0, 2, 'aa')])]);
  assert.deepEqual(run('match("a|")', 'ab'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("|a")', 'ab'), [obj(0, 0, '')]);
});

test('the l flag takes the longest match anywhere, in bytes, the earliest on a tie', () => {
  assert.deepEqual(run('match("a|aa"; "l")', 'aa'), [obj(0, 2, 'aa')]);
  assert.deepEqual(run('match("a|aa")', 'aa'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("b|aaa"; "l")', 'baa'), [obj(0, 1, 'b')]);
  assert.deepEqual(run('match("x|aa"; "l")', 'xaa'), [obj(1, 2, 'aa')]);
  assert.deepEqual(run('match("a|bc"; "l")', 'abc'), [obj(1, 2, 'bc')]);
  assert.deepEqual(run('match("ab|bx"; "l")', 'abx'), [obj(0, 2, 'ab')]);
  assert.deepEqual(run('match("(a)|(aa)"; "l")', 'aa'), [obj(0, 2, 'aa', [noCap(), cap(0, 2, 'aa')])]);
  assert.deepEqual(run('match("a{1,2}?"; "l")', 'aaa'), [obj(0, 2, 'aa')]);
  assert.deepEqual(run('match("a+?"; "gl")', 'aaa'), [obj(0, 3, 'aaa')]);
  assert.deepEqual(run('match("aa|a"; "gl")', 'aab'), [obj(0, 2, 'aa')]);
  assert.deepEqual(run('match("a|aa"; "gl")', 'aab'), [obj(0, 2, 'aa')]);
  assert.deepEqual(run('match("."; "l")', 'a😀b'), [obj(1, 1, '😀')]);
  assert.deepEqual(run('match("."; "l")', 'aéb'), [obj(1, 1, 'é')]);
  assert.deepEqual(run('match("é|aa"; "l")', 'éaa'), [obj(0, 1, 'é')]);
  assert.deepEqual(run('match("."; "gl")', 'a😀b'), [obj(1, 1, '😀'), obj(2, 1, 'b')]);
});

test('a global search steps past each match, one code point past an empty one', () => {
  assert.deepEqual(run('match("a"; "g")', 'aba'), [obj(0, 1, 'a'), obj(2, 1, 'a')]);
  assert.deepEqual(run('match(""; "g")', 'ab'), [obj(0, 0, ''), obj(1, 0, ''), obj(2, 0, '')]);
  assert.deepEqual(run('match("a*"; "g")', 'a'), [obj(0, 1, 'a'), obj(1, 0, '')]);
  assert.deepEqual(run('match("a*"; "g")', 'aa'), [obj(0, 2, 'aa'), obj(2, 0, '')]);
  assert.deepEqual(run('match("a*?"; "g")', 'aa'), [obj(0, 0, ''), obj(1, 0, ''), obj(2, 0, '')]);
  assert.deepEqual(run('match("a{1,2}"; "g")', 'aaa'), [obj(0, 2, 'aa'), obj(2, 1, 'a')]);
  assert.deepEqual(run('match("x*"; "g")', 'abc'), [obj(0, 0, ''), obj(1, 0, ''), obj(2, 0, ''), obj(3, 0, '')]);
  assert.deepEqual(run('match("(x*)"; "g")', 'abc'), [
    obj(0, 0, '', [cap(0, 0, '')]),
    obj(1, 0, '', [cap(1, 0, '')]),
    obj(2, 0, '', [cap(2, 0, '')]),
    obj(3, 0, '', [cap(3, 0, '')]),
  ]);
});

test('the n flag skips empty matches, taking the first non-empty at each start', () => {
  assert.deepEqual(run('test("a*"; "n")', 'b'), [false]);
  assert.deepEqual(run('test("a*")', 'b'), [true]);
  assert.deepEqual(run('test(""; "n")', 'a'), [false]);
  assert.deepEqual(run('match(""; "gn")', 'ab'), []);
  assert.deepEqual(run('match("a*"; "n")', 'b'), []);
  assert.deepEqual(run('match("a*"; "n")', 'ab'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("a*"; "gn")', 'ba'), [obj(1, 1, 'a')]);
  assert.deepEqual(run('match("a*?"; "gn")', 'aa'), [obj(0, 1, 'a'), obj(1, 1, 'a')]);
  assert.deepEqual(run('match("a|"; "gn")', 'ab'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("a|"; "gn")', 'b'), []);
  assert.deepEqual(run('match("x*"; "gn")', 'abc'), []);
});

test('flags m and p let . cross a newline, s does nothing, x frees the spacing', () => {
  assert.deepEqual(run('test("a.b")', 'a\nb'), [false]);
  assert.deepEqual(run('test("a.b"; "m")', 'a\nb'), [true]);
  assert.deepEqual(run('test("a.b"; "p")', 'a\nb'), [true]);
  assert.deepEqual(run('test("a.b"; "s")', 'a\nb'), [false]);
  assert.deepEqual(run('match("a.c"; "m")', 'a\nc'), [obj(0, 3, 'a\nc')]);
  assert.deepEqual(run('match("a.c")', 'a\nc'), []);
  assert.deepEqual(run('test("a b"; "x")', 'a b'), [false]);
  assert.deepEqual(run('test("a  b"; "x")', 'ab'), [true]);
  assert.deepEqual(run(String.raw`test("a # comment\nb"; "x")`, 'ab'), [true]);
  assert.deepEqual(run('test("a#b"; "x")', 'a#b'), [true]);
  assert.deepEqual(run('match("a#b"; "x")', 'a#b'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('test("[#]"; "x")', '#'), [true]);
  assert.deepEqual(run('test("[ ]"; "x")', ' '), [true]);
});

test('^ and $ anchor the whole text, $ also before a final newline', () => {
  assert.deepEqual(run('test("^a")', 'ab'), [true]);
  assert.deepEqual(run('test("^b")', 'ab'), [false]);
  assert.deepEqual(run('test("^b"; "m")', 'a\nb'), [false]);
  assert.deepEqual(run('test("a$")', 'ab'), [false]);
  assert.deepEqual(run('test("b$")', 'ab\n'), [true]);
  assert.deepEqual(run('match("b$")', 'ab\n'), [obj(1, 1, 'b')]);
  assert.deepEqual(run('test("a$")', 'a\nb'), [false]);
  assert.deepEqual(run('match("^")', ''), [obj(0, 0, '')]);
  assert.deepEqual(run('match("$")', ''), [obj(0, 0, '')]);
});

test('classes: ranges, negation, \\d \\w \\s inside, ] and - as literals', () => {
  assert.deepEqual(run('match("[a-c]+")', 'abc'), [obj(0, 3, 'abc')]);
  assert.deepEqual(run('match("[^a]+")', 'abc'), [obj(1, 2, 'bc')]);
  assert.deepEqual(run('test("[a-z]"; "i")', 'A'), [true]);
  assert.deepEqual(run('test("[a-z]")', 'A'), [false]);
  assert.deepEqual(run(String.raw`test("[\\d]")`, '1'), [true]);
  assert.deepEqual(run(String.raw`match("[\\d]")`, 'abc'), []);
  assert.deepEqual(run(String.raw`test("[\\w]")`, 'a'), [true]);
  assert.deepEqual(run(String.raw`test("[\\s]")`, ' '), [true]);
  assert.deepEqual(run(String.raw`test("[^\\d]")`, 'a'), [true]);
  assert.deepEqual(run(String.raw`test("[^\\d]")`, '5'), [false]);
  assert.deepEqual(run('test("[]a]")', ']'), [true]);
  assert.deepEqual(run('test("[-a]")', '-'), [true]);
  assert.deepEqual(run('test("[a-]")', 'a'), [true]);
  assert.deepEqual(run(String.raw`test("[a\\-c]")`, 'a-c'), [true]);
});

test('lookahead is zero-width and its captures stand', () => {
  assert.deepEqual(run('match("a(?=X)")', 'aXb'), [obj(0, 1, 'a')]);
  assert.deepEqual(run('match("a(?=X)")', 'axb'), []);
  assert.deepEqual(run('match("a(?!Y)b")', 'aXb'), []);
  assert.deepEqual(run('match("a(?=(b))")', 'ab'), [obj(0, 1, 'a', [cap(1, 1, 'b')])]);
  assert.deepEqual(run('match("a(?=b)b")', 'ab'), [obj(0, 2, 'ab')]);
  assert.deepEqual(run('match("a(?=b)c")', 'ab'), []);
});

test('offsets and lengths count code points', () => {
  assert.deepEqual(run('match(".")', '😀a'), [obj(0, 1, '😀')]);
  assert.deepEqual(run('match("a")', '😀a'), [obj(1, 1, 'a')]);
  assert.deepEqual(run('match("."; "g")', '😀😀'), [obj(0, 1, '😀'), obj(1, 1, '😀')]);
  assert.deepEqual(run('match("b")', 'a😀b'), [obj(2, 1, 'b')]);
  assert.deepEqual(run('match("😀")', 'é😀'), [obj(1, 1, '😀')]);
  assert.deepEqual(run('match(".")', 'é'), [obj(0, 1, 'é')]);
});
