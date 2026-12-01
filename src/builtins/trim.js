// L51-trim: trim/0, ltrim/0, rtrim/0.
//
// jq strips whitespace from the ends of a string. The set it strips is
// exactly the Unicode White_Space property: 25 code points.
// JavaScript's \s is the wrong set for this (it trims U+FEFF, which jq
// keeps, and it does not trim U+0085, which jq strips), so the set is
// written out by hand and the ends are walked by code point, so an
// astral character is never split.

import { defineBuiltin } from '../core/registry.js';
import { JqError } from '../core/errors.js';

/** The Unicode White_Space property, all 25 code points. */
const WHITE_SPACE = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006,
  0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f,
  0x205f, 0x3000,
]);

/** The first index of `s` that is not whitespace. */
function firstKept(s) {
  let start = 0;
  while (start < s.length) {
    const cp = s.codePointAt(start);
    if (!WHITE_SPACE.has(cp)) break;
    start += cp > 0xffff ? 2 : 1;
  }
  return start;
}

/**
 * One past the last index of `s` that is not whitespace.
 * codePointAt on a trailing low surrogate returns the surrogate
 * itself, which is never whitespace, so an astral character at the
 * end is never split.
 */
function lastKept(s) {
  let end = s.length;
  while (end > 0) {
    const cp = s.codePointAt(end - 1);
    if (!WHITE_SPACE.has(cp)) break;
    end -= cp > 0xffff ? 2 : 1;
  }
  return end;
}

/** The input, or jq's error for anything that is not a string. */
function requireString(input) {
  if (typeof input !== 'string') {
    throw new JqError('trim input must be a string');
  }
  return input;
}

defineBuiltin({
  name: 'trim',
  arity: 0,
  fn(input) {
    const s = requireString(input);
    return s.slice(firstKept(s), lastKept(s));
  },
});

defineBuiltin({
  name: 'ltrim',
  arity: 0,
  fn(input) {
    const s = requireString(input);
    return s.slice(firstKept(s));
  },
});

defineBuiltin({
  name: 'rtrim',
  arity: 0,
  fn(input) {
    const s = requireString(input);
    return s.slice(0, lastKept(s));
  },
});
