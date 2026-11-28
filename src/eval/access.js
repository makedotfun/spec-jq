// L06-access: field access, `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null, each
// optional with a `?` straight after it. Its row is in DESIGN.md "Leaves". The semantics are jq-1.8.2's
// jv_get (src/jv_aux.c): an index runs its key on the input before the term, so the key's outputs are outermost
// and the term's fastest; a slice runs its start bound outermost, its end bound next, the term fastest. A slice
// is an index whose key is the object {"start": ..., "end": ...}, an open end read as null, so the two share
// one path through indexValue and sliceValue below.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, objectOf, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

/** The largest and smallest integers jq's index arithmetic keeps (C's INT_MAX and INT_MIN). */
const INT_MAX = 2147483647;
const INT_MIN = -2147483648;

/** jq's `Cannot index <type> with <type> (<key>)` for a value and key that do not index. */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${describe(key)}`);
}

/**
 * The element of `array` at `key`, jq's array arm of jv_get: a fractional index truncates toward zero, a
 * negative one counts from the end, one out of range gives null, NaN gives null.
 */
function arrayIndex(array, key) {
  if (Number.isNaN(key)) return null;
  let index = key;
  if (index < INT_MIN) index = INT_MIN;
  if (index > INT_MAX) index = INT_MAX;
  index = Math.trunc(index);
  if (index < 0) index += array.length;
  return index >= 0 && index < array.length ? array[index] : null;
}

/**
 * Whether jq counts `a` and `b` equal (jv_equal): numbers by value, strings by content, arrays and objects
 * element by element, key order aside. NaN equals nothing, not even itself.
 */
function deepEqual(a, b, depth) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (depth > 10000) throw new JqError('Equality check too deep');
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i], depth + 1)) return false;
    }
    return true;
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!hasKey(b, key) || !deepEqual(a[key], b[key], depth + 1)) return false;
  }
  return true;
}

/**
 * The starts at which `sub` occurs in `array` as one run (jv_array_indexes): an empty `sub` occurs nowhere,
 * and a run that starts at one place and one that starts at the next both count.
 */
function arrayIndexes(array, sub) {
  const found = [];
  for (let i = 0; i < array.length; i++) {
    let at = -1;
    for (let j = 0; j < sub.length; j++) {
      if (i + j >= array.length || !deepEqual(array[i + j], sub[j], 0)) {
        at = -1;
        break;
      }
      if (j === 0) at = i;
    }
    if (at >= 0) found.push(at);
  }
  return found;
}

/**
 * The [start, end) of a slice of length `length` (parse_slice in jv_aux.c): the start rounds down, the end
 * rounds up, each clamped into the value, a missing end reading as the length.
 */
function sliceBounds(length, start, end) {
  let low = Number.isNaN(start) ? 0 : start;
  if (low < 0) low += length;
  if (low < 0) low = 0;
  if (low > length) low = length;
  const from = low > INT_MAX ? INT_MAX : Math.trunc(low);
  let high = Number.isNaN(end) ? length : end;
  if (high < 0) high += length;
  if (high < 0) high = from;
  let to = high > INT_MAX ? INT_MAX : Math.trunc(high);
  if (to > length) to = length;
  if (to < length) to += to < high ? 1 : 0;
  if (to < from) to = from;
  return [from, to];
}

/**
 * The [start, end] an object key slices with, `null` for an open end: a bound that is missing, or is there but
 * is no number, is the slice error; a bound that is there as null reads as its open end.
 */
function sliceEnds(key) {
  const start = hasKey(key, 'start') ? key.start : undefined;
  const end = hasKey(key, 'end') ? key.end : undefined;
  if (start === undefined || end === undefined) {
    throw new JqError('Array/string slice indices must be integers');
  }
  if ((start !== null && typeof start !== 'number') || (end !== null && typeof end !== 'number')) {
    throw new JqError('Array/string slice indices must be integers');
  }
  return [start, end];
}

/** The object key a slice is ({"start": ..., "end": ...}, an open end null), as jq's compiler builds it. */
function sliceKey(from, to) {
  return objectOf([['start', from], ['end', to]]);
}

/**
 * indexValue(value, key): jq's `.[key]` on one value (jv_get). An array key on an array gives the indices of
 * that sub-array; an object key slices an array or a string; null takes any string, number or object key and
 * gives null.
 */
export function indexValue(value, key) {
  if (value === null) {
    if (typeof key === 'string' || typeof key === 'number' || isObject(key)) return null;
    throw cannotIndex(value, key);
  }
  if (isObject(value)) {
    if (typeof key === 'string') return hasKey(value, key) ? value[key] : null;
    throw cannotIndex(value, key);
  }
  if (Array.isArray(value)) {
    if (typeof key === 'number') return arrayIndex(value, key);
    if (isObject(key)) return sliceValue(value, ...sliceEnds(key));
    if (Array.isArray(key)) return arrayIndexes(value, key);
    throw cannotIndex(value, key);
  }
  if (typeof value === 'string') {
    if (isObject(key)) return sliceValue(value, ...sliceEnds(key));
    throw cannotIndex(value, key);
  }
  throw cannotIndex(value, key);
}

/**
 * sliceValue(value, from, to): jq's `.[from:to]` on one value, `null` for an open end. A bound that is no
 * number is the slice error; a value that is no array, string or null cannot be sliced.
 */
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (!Array.isArray(value) && typeof value !== 'string') throw cannotIndex(value, sliceKey(from, to));
  if ((from !== null && typeof from !== 'number') || (to !== null && typeof to !== 'number')) {
    throw new JqError('Array/string slice indices must be integers');
  }
  if (typeof value === 'string') {
    const points = Array.from(value);
    const [start, end] = sliceBounds(points.length, from ?? 0, to ?? points.length);
    return points.slice(start, end).join('');
  }
  const [start, end] = sliceBounds(value.length, from ?? 0, to ?? value.length);
  return value.slice(start, end);
}

/** Yields what `produce` gives, once, swallowing a runtime error when the index or slice is optional. */
function* maybeYield(optional, produce) {
  if (!optional) {
    yield produce();
    return;
  }
  try {
    yield produce();
  } catch (error) {
    if (!(error instanceof JqError)) throw error;
  }
}

/** The outputs of a slice bound on `input`, or the one open end when the bound is absent. */
function boundOutputs(bound, input, env) {
  return bound === null ? [null] : evaluate(bound, input, env);
}

function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(node.target, input, env)) {
      yield* maybeYield(node.optional, () => indexValue(target, key));
    }
  }
}

function* evaluateSlice(node, input, env) {
  for (const from of boundOutputs(node.from, input, env)) {
    for (const to of boundOutputs(node.to, input, env)) {
      for (const target of evaluate(node.target, input, env)) {
        yield* maybeYield(node.optional, () => sliceValue(target, from, to));
      }
    }
  }
}

/** An Index or Slice node with `?` taken when it follows, for `.foo`, `."s"`, `.[e]` and slices alike. */
function finishIndex(p, node) {
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** `.foo` at the start of a term: the field of the identity. */
function parseFieldPrefix(p, token) {
  return finishIndex(p, { kind: 'Index', target: { kind: 'Identity' }, key: { kind: 'Literal', value: token.value } });
}

/** `.foo` after a term: the field of that term. */
function parseField(p, left, token) {
  return finishIndex(p, { kind: 'Index', target: left, key: { kind: 'Literal', value: token.value } });
}

/** The key of a `."..."` string: a literal for a plain string, a template when it interpolates. */
function stringKey(p, token) {
  const parts = token.value;
  if (parts.length === 1 && typeof parts[0] === 'string') return { kind: 'Literal', value: parts[0] };
  return parseTemplate(p, token, (node) => node);
}

/** `."s"` after a term, or after a bare `.`: the string key of that term. */
function parseDotstring(p, left, token) {
  return finishIndex(p, { kind: 'Index', target: left, key: stringKey(p, token) });
}

/** `.[e]` or `.[a:b]` after a term, or after a bare `.`: a slice needs at least one bound. */
function parseBracket(p, left) {
  const from = p.at(':') ? null : p.parseQuery();
  if (p.accept(':') !== null) {
    const to = p.at(']') ? null : p.parseQuery();
    if (from === null && to === null) p.fail('a slice needs at least one bound');
    p.expect(']');
    return finishIndex(p, { kind: 'Slice', target: left, from, to });
  }
  p.expect(']');
  return finishIndex(p, { kind: 'Index', target: left, key: from });
}

defineSyntax('prefix', 'field', parseFieldPrefix);
defineSyntax('postfix', 'field', parseField);
defineSyntax('postfix', '[', parseBracket);
defineSyntax('postfix', 'dotstring', parseDotstring);
defineNode('Index', evaluateIndex);
defineNode('Slice', evaluateSlice);
