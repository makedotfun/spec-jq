// L55-flatten-reverse: flatten/0, flatten/1, reverse/0.
//
// flatten removes levels of nesting; reverse is jq's
// [.[length - 1 - range(length)]]. Both were verified against
// jq 1.8.2 case by case, including the corners: a fractional depth
// flattens without limit, a non-number depth only touches d - 1 when
// a nested array is reached, and NaN counts as a negative depth.

import { defineBuiltin } from '../core/registry.js';
import { JqError } from '../core/errors.js';
import { describe, typeError, typeError2 } from '../core/messages.js';
import { isObject, typeOf } from '../core/value.js';

/**
 * The values of [.[]]: an array's elements, an object's values.
 * Anything else cannot be iterated.
 */
function iterate(input) {
  if (Array.isArray(input)) {
    return [...input];
  }
  if (isObject(input)) {
    return Object.values(input);
  }
  throw new JqError(`Cannot iterate over ${describe(input)}`);
}

/**
 * Whether a depth is negative in jq's total order: null, false and
 * true sort before the numbers, and a number is negative when it is
 * below zero. NaN counts as below zero in jq (nan < 0 is true), while
 * a string, array or object sorts above the numbers.
 */
function isNegativeDepth(d) {
  if (d === null || d === false || d === true) {
    return true;
  }
  if (typeof d === 'number') {
    return Number.isNaN(d) || d < 0;
  }
  return false;
}

/**
 * Remove exactly `levels` levels of nesting; Infinity removes them
 * all. Levels are only spent on nested arrays, so a huge integer
 * depth still stops when the nesting runs out.
 */
function flattenLevels(input, levels) {
  if (levels <= 0) {
    return iterate(input);
  }
  const out = [];
  for (const item of iterate(input)) {
    if (Array.isArray(item)) {
      out.push(...flattenLevels(item, levels - 1));
    } else {
      out.push(item);
    }
  }
  return out;
}

/**
 * A non-number depth: d - 1 is only evaluated when a nested array is
 * reached, so a flat input passes through untouched and the first
 * nested array raises the subtraction error.
 */
function flattenNonNumber(input, d) {
  const out = [];
  for (const item of iterate(input)) {
    if (Array.isArray(item)) {
      throw typeError2(d, 1, 'cannot be subtracted');
    }
    out.push(item);
  }
  return out;
}

function flattenDepth(input, d) {
  if (isNegativeDepth(d)) {
    throw new JqError('flatten depth must not be negative');
  }
  if (typeof d === 'number') {
    // An integer depth removes that many levels; a fractional depth
    // removes them all (jq 1.8.2: [[[1]]] | flatten(0.5) is [1]).
    return flattenLevels(input, Number.isInteger(d) ? d : Infinity);
  }
  return flattenNonNumber(input, d);
}

/** The number of code points in a string. */
function codePointLength(s) {
  let n = 0;
  let i = 0;
  while (i < s.length) {
    const cp = s.codePointAt(i);
    i += cp > 0xffff ? 2 : 1;
    n += 1;
  }
  return n;
}

/**
 * jq's length, by type: a string counts code points, a number its
 * absolute value, an object its keys; a boolean has no length.
 */
function jqLength(input) {
  if (input === null) {
    return 0;
  }
  const t = typeOf(input);
  if (t === 'boolean') {
    throw typeError(input, 'has no length');
  }
  if (t === 'number') {
    return Math.abs(input);
  }
  if (t === 'string') {
    return codePointLength(input);
  }
  if (t === 'array') {
    return input.length;
  }
  return Object.keys(input).length;
}

/**
 * reverse is [.[length - 1 - range(length)]]: an array is reversed
 * shallowly, a value of length zero gives [], and any other value
 * fails on its first index, length - 1.
 */
function reverseValue(input) {
  const len = jqLength(input);
  if (len === 0) {
    return [];
  }
  if (Array.isArray(input)) {
    return [...input].reverse();
  }
  throw new JqError(`Cannot index ${typeOf(input)} with ${describe(len - 1)}`);
}

defineBuiltin({
  name: 'flatten',
  arity: 0,
  fn(input) {
    return flattenLevels(input, Infinity);
  },
});

defineBuiltin({
  name: 'flatten',
  arity: 1,
  fn(input, d) {
    return flattenDepth(input, d);
  },
});

defineBuiltin({
  name: 'reverse',
  arity: 0,
  fn(input) {
    return reverseValue(input);
  },
});
