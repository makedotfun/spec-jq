import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

// Every code point of the Unicode White_Space property.
const WHITE_SPACE = [
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006,
  0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f,
  0x205f, 0x3000,
];
const ws = String.fromCodePoint(...WHITE_SPACE);

test('trims whitespace from both ends', () => {
  assert.deepEqual(run('trim', '  abc  '), ['abc']);
  assert.deepEqual(run('trim', ws + 'abc' + ws), ['abc']);
  assert.deepEqual(run('trim', 'abc'), ['abc']);
  assert.deepEqual(run('trim', ''), ['']);
  assert.deepEqual(run('trim', ws), ['']);
});

test('ltrim and rtrim trim one end only', () => {
  assert.deepEqual(run('ltrim', '  abc  '), ['abc  ']);
  assert.deepEqual(run('rtrim', '  abc  '), ['  abc']);
  assert.deepEqual(run('ltrim', ws + 'abc'), ['abc']);
  assert.deepEqual(run('rtrim', 'abc' + ws), ['abc']);
});

test('only White_Space is trimmed', () => {
  // U+FEFF and U+200B are not White_Space: they stay.
  assert.deepEqual(run('trim', '\uFEFFabc\uFEFF'), ['\uFEFFabc\uFEFF']);
  assert.deepEqual(run('trim', '\u200Babc\u200B'), ['\u200Babc\u200B']);
  // U+0085, U+00A0 and U+3000 are White_Space: they go.
  assert.deepEqual(run('trim', '\u0085abc\u0085'), ['abc']);
  assert.deepEqual(run('trim', '\u00A0abc\u00A0'), ['abc']);
  assert.deepEqual(run('trim', '\u3000abc\u3000'), ['abc']);
});

test('keeps astral characters intact', () => {
  assert.deepEqual(run('trim', '  \u{1F600}  '), ['\u{1F600}']);
  assert.deepEqual(run('ltrim', ' \u{1F600}x'), ['\u{1F600}x']);
  assert.deepEqual(run('rtrim', 'x\u{1F600} '), ['x\u{1F600}']);
});

test('rejects non-string input with jq message', () => {
  assert.deepEqual(run('try trim catch .', 123), ['trim input must be a string']);
  assert.deepEqual(run('try ltrim catch .', null), ['trim input must be a string']);
  assert.deepEqual(run('try rtrim catch .', [1]), ['trim input must be a string']);
  assert.deepEqual(run('try trim catch .', true), ['trim input must be a string']);
  assert.deepEqual(run('try trim catch .', { a: 1 }), ['trim input must be a string']);
  assert.throws(() => run('trim', 123), (e) => e.name === 'JqError' && e.value === 'trim input must be a string');
});
