// L70-regex: test/1/2 and match/1/2 over the Oniguruma subset jq 1.8.2 uses. The t/m helpers
// build the filter from a regex string (JSON.stringify), so a regex escape is written once.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const t = (regex, flags) => (flags === undefined ? `test(${JSON.stringify(regex)})` : `test(${JSON.stringify(regex)}; ${JSON.stringify(flags)})`);
const m = (regex, flags) => (flags === undefined ? `match(${JSON.stringify(regex)})` : `match(${JSON.stringify(regex)}; ${JSON.stringify(flags)})`);

test('test matches a plain pattern, an empty pattern, and a pattern anywhere in the input', () => {
  assert.deepEqual(run(t('b'), 'abc'), [true]);
  assert.deepEqual(run(t('d'), 'abc'), [false]);
  assert.deepEqual(run(t(''), 'abc'), [true]);
  assert.deepEqual(run(t(''), ''), [true]);
  assert.deepEqual(run(t('a'), ''), [false]);
  assert.deepEqual(run(t('a.c'), 'abc'), [true]);
  assert.deepEqual(run(t('a.+c'), 'abc'), [true]);
  assert.deepEqual(run(t('a.*c'), 'abc'), [true]);
  assert.deepEqual(run(t('a.?c'), 'abc'), [true]);
});

test('match returns the match object with code-point offset, length, string and captures', () => {
  assert.deepEqual(run(m('b'), 'abc'), [{ offset: 1, length: 1, string: 'b', captures: [] }]);
  assert.deepEqual(run(m('x'), 'abc'), []);
  assert.deepEqual(run(m('(a)(b)?'), 'abc'), [{
    offset: 0, length: 2, string: 'ab',
    captures: [
      { offset: 0, length: 1, string: 'a', name: null },
      { offset: 1, length: 1, string: 'b', name: null },
    ],
  }]);
  assert.deepEqual(run(m('(a)|(b)'), 'abc'), [{
    offset: 0, length: 1, string: 'a',
    captures: [
      { offset: 0, length: 1, string: 'a', name: null },
      { offset: -1, string: null, length: 0, name: null },
    ],
  }]);
  assert.deepEqual(run(m('a(b)?'), 'a'), [{
    offset: 0, length: 1, string: 'a',
    captures: [{ offset: -1, string: null, length: 0, name: null }],
  }]);
  assert.deepEqual(run(m('a(b)?'), 'ab'), [{
    offset: 0, length: 2, string: 'ab',
    captures: [{ offset: 1, length: 1, string: 'b', name: null }],
  }]);
  assert.deepEqual(run(m('(?<x>a)(?<x>b)'), 'ab'), [{
    offset: 0, length: 2, string: 'ab',
    captures: [
      { offset: 0, length: 1, string: 'a', name: 'x' },
      { offset: 1, length: 1, string: 'b', name: 'x' },
    ],
  }]);
  assert.deepEqual(run(m('a'), '😀a'), [{ offset: 1, length: 1, string: 'a', captures: [] }]);
});

test('the g flag yields every match, advancing one code point over an empty match', () => {
  assert.deepEqual(run(m('a*', 'g'), 'aaa'), [
    { offset: 0, length: 3, string: 'aaa', captures: [] },
    { offset: 3, length: 0, string: '', captures: [] },
  ]);
  assert.deepEqual(run(m('a*', 'g'), 'b'), [
    { offset: 0, length: 0, string: '', captures: [] },
    { offset: 1, length: 0, string: '', captures: [] },
  ]);
  assert.deepEqual(run(m('', 'g'), ''), [{ offset: 0, length: 0, string: '', captures: [] }]);
  assert.deepEqual(run(m('\\w+', 'g'), 'hello world'), [
    { offset: 0, length: 5, string: 'hello', captures: [] },
    { offset: 6, length: 5, string: 'world', captures: [] },
  ]);
  assert.deepEqual(run(m('a', 'g'), 'aba'), [
    { offset: 0, length: 1, string: 'a', captures: [] },
    { offset: 2, length: 1, string: 'a', captures: [] },
  ]);
});

test('the n flag ignores empty matches and the l flag takes the longest match in the rest', () => {
  assert.deepEqual(run(m('a*', 'gn'), 'aab'), [{ offset: 0, length: 2, string: 'aa', captures: [] }]);
  assert.deepEqual(run(m('a*', 'n'), 'aab'), [{ offset: 0, length: 2, string: 'aa', captures: [] }]);
  assert.deepEqual(run(m('a|bb', 'l'), 'abb'), [{ offset: 1, length: 2, string: 'bb', captures: [] }]);
  assert.deepEqual(run(m('aa|bb', 'l'), 'aabb'), [{ offset: 0, length: 2, string: 'aa', captures: [] }]);
  assert.deepEqual(run(m('b|a', 'l'), 'ab'), [{ offset: 0, length: 1, string: 'a', captures: [] }]);
  assert.deepEqual(run(m('a|aa', 'lg'), 'aaa'), [
    { offset: 0, length: 2, string: 'aa', captures: [] },
    { offset: 2, length: 1, string: 'a', captures: [] },
  ]);
});

test('anchors: ^ is the start, $ is the end or before a final newline, \\A \\z \\Z \\G', () => {
  assert.deepEqual(run(t('^a'), 'abc'), [true]);
  assert.deepEqual(run(t('^b'), 'abc'), [false]);
  assert.deepEqual(run(t('a$'), 'a'), [true]);
  assert.deepEqual(run(t('a$'), 'a\n'), [true]);
  assert.deepEqual(run(t('a$'), 'a\r'), [false]);
  assert.deepEqual(run(t('a\\z'), 'a\n'), [false]);
  assert.deepEqual(run(t('a\\Z'), 'a\n'), [true]);
  assert.deepEqual(run(t('\\Aabc'), 'abc'), [true]);
  assert.deepEqual(run(t('\\Aabc'), 'xabc'), [false]);
  assert.deepEqual(run(t('abc\\z'), 'abc'), [true]);
  assert.deepEqual(run(t('abc\\G'), 'abc'), [false]);
  assert.deepEqual(run(t('^abc$'), 'abc'), [true]);
  assert.deepEqual(run(t('c$'), 'abc\n'), [true]);
});

test('the dot does not match a newline, but does match \\r and the Unicode line separators', () => {
  assert.deepEqual(run(t('a.b'), 'a\nb'), [false]);
  assert.deepEqual(run(t('a.b'), 'a\rb'), [true]);
  assert.deepEqual(run(t('a.b'), 'a\u2028b'), [true]);
  assert.deepEqual(run(t('a.b', 'm'), 'a\nb'), [true]);
  assert.deepEqual(run(t('a.b', 'p'), 'a\nb'), [true]);
  assert.deepEqual(run(t('\\N'), 'a'), [true]);
  assert.deepEqual(run(t('\\N'), '\n'), [false]);
  assert.deepEqual(run(t('\\O'), '\n'), [true]);
});

test('\\b is a Unicode word boundary, \\R is one line break, \\X is one grapheme cluster', () => {
  assert.deepEqual(run(t('é\\b'), 'é'), [true]);
  assert.deepEqual(run(t('é\\bx'), 'éx'), [false]);
  assert.deepEqual(run(t('\\bé'), 'xé'), [false]);
  assert.deepEqual(run(t('a\\Rb'), 'a\r\nb'), [true]);
  assert.deepEqual(run(t('a\\Rb'), 'a\nb'), [true]);
  assert.deepEqual(run(t('a\\Rb'), 'a\rb'), [true]);
  assert.deepEqual(run(m('\\X'), 'e\u0301'), [{ offset: 0, length: 2, string: 'e\u0301', captures: [] }]);
  assert.deepEqual(run(t('e\\y'), 'e\u0301'), [false]);
  assert.deepEqual(run(t('e\\Y'), 'e\u0301'), [true]);
  assert.deepEqual(run(t('a\\y'), 'a'), [true]);
});

test('\\d \\w \\s are Unicode classes, not the ASCII ones', () => {
  assert.deepEqual(run(t('\\d'), '5'), [true]);
  assert.deepEqual(run(t('\\d'), '٥'), [true]);
  assert.deepEqual(run(t('\\d'), '²'), [false]);
  assert.deepEqual(run(t('\\w'), '²'), [true]);
  assert.deepEqual(run(t('\\w'), 'Ⅷ'), [true]);
  assert.deepEqual(run(t('\\w'), '‿'), [true]);
  assert.deepEqual(run(t('\\w'), '\u0301'), [true]);
  assert.deepEqual(run(t('\\w'), ' '), [false]);
  assert.deepEqual(run(t('\\s'), ' '), [true]);
  assert.deepEqual(run(t('\\s'), '\u00A0'), [true]);
  assert.deepEqual(run(t('\\s'), '\u0085'), [true]);
  assert.deepEqual(run(t('\\s'), '\uFEFF'), [false]);
  assert.deepEqual(run(t('\\S'), 'a'), [true]);
  assert.deepEqual(run(t('\\D'), 'a'), [true]);
});

test('\\p names and POSIX brackets, and the effect of the i flag on each', () => {
  assert.deepEqual(run(t('\\p{Greek}'), 'α'), [true]);
  assert.deepEqual(run(t('\\p{greek}'), 'α'), [true]);
  assert.deepEqual(run(t('\\p{GREEK}'), 'α'), [true]);
  assert.deepEqual(run(t('\\p{Greek}'), 'a'), [false]);
  assert.deepEqual(run(t('\\p{L}'), 'a'), [true]);
  assert.deepEqual(run(t('\\p{Nd}'), '5'), [true]);
  assert.deepEqual(run(t('\\p{Lu}'), 'A'), [true]);
  assert.deepEqual(run(t('\\p{LU}'), 'A'), [true]);
  assert.deepEqual(run(t('\\p{White_Space}'), ' '), [true]);
  assert.deepEqual(run(t('\\P{Lu}'), 'a'), [true]);
  assert.deepEqual(run(t('\\p{Word}'), '5'), [true]);
  assert.deepEqual(run(t('[[:alpha:]]'), 'a'), [true]);
  assert.deepEqual(run(t('[[:alpha:]]'), '5'), [false]);
  assert.deepEqual(run(t('[[:^alpha:]]'), '5'), [true]);
  assert.deepEqual(run(t('[[:digit:]]'), '5'), [true]);
  assert.deepEqual(run(t('[[:blank:]]'), '\t'), [true]);
  assert.deepEqual(run(t('[[:upper:]]'), 'A'), [true]);
  assert.deepEqual(run(t('[[:xdigit:]]'), 'f'), [true]);
  assert.deepEqual(run(t('[[:ascii:]]'), 'é'), [false]);
  assert.deepEqual(run(t('\\p{Ll}', 'i'), 'É'), [false]);
  assert.deepEqual(run(t('[[:upper:]]', 'i'), 'a'), [true]);
  assert.deepEqual(run(t('[[:^upper:]]', 'i'), 'a'), [true]);
  assert.deepEqual(run(t('[[:^upper:]]', 'i'), 'A'), [true]);
  assert.deepEqual(run(t('[[:^upper:]]', 'i'), '5'), [true]);
});

test('character classes: ranges, negation, POSIX brackets, nesting is literal, ] first', () => {
  assert.deepEqual(run(t('[a-c]'), 'b'), [true]);
  assert.deepEqual(run(t('[a-c]'), 'd'), [false]);
  assert.deepEqual(run(t('[^a-c]'), 'd'), [true]);
  assert.deepEqual(run(t('[a-]'), '-'), [true]);
  assert.deepEqual(run(t('[]]'), ']'), [true]);
  assert.deepEqual(run(t('[^]]'), 'a'), [true]);
  assert.deepEqual(run(t('[a-z&&[^c]]'), 'a]'), [true]);
  assert.deepEqual(run(t('[a-z&&[^c]]'), 'a'), [false]);
  assert.deepEqual(run(t('[[a]]'), 'a]'), [true]);
  assert.deepEqual(run(t('[\\d-z]'), '5'), [true]);
  assert.deepEqual(run(t('[\\1]'), '\x01'), [true]);
  assert.deepEqual(run(t('[\\b]'), '\x08'), [true]);
  assert.deepEqual(run(t('[-a]'), '-'), [true]);
});

test('the i flag folds case the jq way, including ſ and K', () => {
  assert.deepEqual(run(t('s', 'i'), 'ſ'), [true]);
  assert.deepEqual(run(t('k', 'i'), 'K'), [true]);
  assert.deepEqual(run(t('[a-z]', 'i'), 'ſ'), [true]);
  assert.deepEqual(run(t('S', 'i'), 'ſ'), [true]);
  assert.deepEqual(run(t('A', 'i'), 'a'), [true]);
  assert.deepEqual(run(t('a', 'i'), 'A'), [true]);
  assert.deepEqual(run(t('i', 'i'), 'İ'), [false]);
  assert.deepEqual(run(t('[^a]', 'i'), 'A'), [false]);
  assert.deepEqual(run(t('[^a]', 'i'), 'b'), [true]);
  assert.deepEqual(run(t('[a-z]', 'i'), 'É'), [false]);
});

