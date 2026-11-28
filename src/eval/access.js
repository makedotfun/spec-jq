// L06-access: field, index and slice access — `.foo`, `."foo"`, `.[e]`, `.[a:b]`,
// each optional with a trailing `?`. This leaf owns the Index and Slice nodes and
// the shared `indexValue` and `sliceValue` helpers later leaves build on.
//
// Semantics follow jq 1.8.2 (jv_get and parse_slice in jv_aux.c, DESIGN.md §14):
//   - an object indexed by a string returns the value, or null when the key is missing
//   - an array indexed by a number truncates toward zero, wraps negatives by the
//     length, and returns null out of range (NaN is null)
//   - an array or a string indexed by an object is a slice; the object must carry
//     both "start" and "end" (null means open), extra keys are ignored
//   - an array indexed by an array returns the indices where the key occurs as a
//     contiguous subsequence (an empty key matches nowhere)
//   - null indexed by a string, number or object is null
//   - anything else errors: `Cannot index <type> with <type> (<key>)`
//   - a slice bound that is not a number (or null) errors with
//     `Array/string slice indices must be integers`

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

/** The largest integer a C `int` holds; jq clamps slice bounds and indices to it. */
const INT_MAX = 2147483647;
/** The smallest integer a C `int` holds. */
const INT_MIN = -2147483648;
const SLICE_BOUNDS_ERROR = 'Array/string slice indices must be integers';

/** The error jq raises when a value cannot be indexed by a key. */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

/**
 * jq `==` on two values: numbers by value (-0 equals 0, NaN never equals),
 * objects order-insensitive, arrays element-wise. Used for array-index matches.
 */
function jqEquals(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (a === null || b === null) return a === b;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => jqEquals(item, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every((key) => hasKey(b, key) && jqEquals(a[key], b[key]));
  }
  return a === b;
}

/** The indices where `key` occurs in `array` as a contiguous subsequence. */
function arrayIndexes(array, key) {
  if (key.length === 0) return [];
  const found = [];
  for (let i = 0; i < array.length; i += 1) {
    let match = true;
    for (let j = 0; j < key.length; j += 1) {
      if (i + j >= array.length || !jqEquals(array[i + j], key[j])) {
        match = false;
        break;
      }
    }
    if (match) found.push(i);
  }
  return found;
}

/**
 * Resolve slice bounds `from`/`to` (numbers, or null for an open end) into
 * [start, end] over `length`, exactly as jq's parse_slice does: NaN means
 * open, negatives wrap by the length, a fractional end within range rounds up.
 */
function sliceBounds(length, from, to) {
  let dstart = from === null ? 0 : from;
  let dend = to === null ? length : to;
  if (Number.isNaN(dstart)) dstart = 0;
  if (dstart < 0) dstart += length;
  if (dstart < 0) dstart = 0;
  if (dstart > length) dstart = length;
  const start = Math.trunc(dstart > INT_MAX ? INT_MAX : dstart);
  if (Number.isNaN(dend)) dend = length;
  if (dend < 0) dend += length;
  if (dend < 0) dend = start;
  let end = Math.trunc(dend > INT_MAX ? INT_MAX : dend);
  if (end > length) end = length;
  if (end < length) end += end < dend ? 1 : 0;
  if (end < start) end = start;
  return [start, end];
}

/**
 * Slice an array or a string by `from`/`to` (numbers, or null for an open end).
 * Null is null; anything else that is not an array or a string errors.
 */
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (!Array.isArray(value) && typeof value !== 'string') {
    throw cannotIndex(value, { start: from, end: to });
  }
  if ((from !== null && typeof from !== 'number') || (to !== null && typeof to !== 'number')) {
    throw new JqError(SLICE_BOUNDS_ERROR);
  }
  const length = Array.isArray(value) ? value.length : Array.from(value).length;
  const [start, end] = sliceBounds(length, from, to);
  if (Array.isArray(value)) return value.slice(start, end);
  return Array.from(value).slice(start, end).join('');
}

/** Slice `value` by the "start"/"end" of the object `key`; both keys must be present. */
function sliceFromObject(value, key) {
  const start = hasKey(key, 'start') ? key.start : undefined;
  const end = hasKey(key, 'end') ? key.end : undefined;
  if (start === undefined || end === undefined) throw new JqError(SLICE_BOUNDS_ERROR);
  return sliceValue(value, start, end);
}

/** One array element by a number key: truncate toward zero, wrap negatives, null out of range. */
function arrayIndex(array, key) {
  if (Number.isNaN(key)) return null;
  let index = key;
  if (index < INT_MIN) index = INT_MIN;
  if (index > INT_MAX) index = INT_MAX;
  index = Math.trunc(index);
  if (index < 0) index += array.length;
  if (index < 0 || index >= array.length) return null;
  return array[index];
}

/**
 * The single index of `value` by `key`, jq's jv_get. Later leaves build on this
 * (and on sliceValue) for the operators that need an index.
 */
export function indexValue(value, key) {
  if (isObject(value) && typeof key === 'string') {
    return hasKey(value, key) ? value[key] : null;
  }
  if (Array.isArray(value) && typeof key === 'number') return arrayIndex(value, key);
  if (Array.isArray(value) && isObject(key)) return sliceFromObject(value, key);
  if (typeof value === 'string' && isObject(key)) return sliceFromObject(value, key);
  if (Array.isArray(value) && Array.isArray(key)) return arrayIndexes(value, key);
  if (value === null && (typeof key === 'string' || typeof key === 'number' || isObject(key))) {
    return null;
  }
  throw cannotIndex(value, key);
}

/**
 * Evaluate an Index node: the key runs on the input first, then the target
 * runs once per key, outermost key first — jq's order. Only an index error is
 * suppressed by `?`; errors from the key or the target themselves propagate.
 */
function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(node.target, input, env)) {
      try {
        yield indexValue(target, key);
      } catch (err) {
        if (node.optional && err instanceof JqError) continue;
        throw err;
      }
    }
  }
}

/**
 * Evaluate a Slice node: the `from` bound runs first, then `to`, then the
 * target once per pair, outermost first — jq's order. An open end is null.
 */
function* evaluateSlice(node, input, env) {
  const froms = node.from === null ? [null] : evaluate(node.from, input, env);
  for (const from of froms) {
    const tos = node.to === null ? [null] : evaluate(node.to, input, env);
    for (const to of tos) {
      for (const target of evaluate(node.target, input, env)) {
        try {
          yield sliceValue(target, from, to);
        } catch (err) {
          if (node.optional && err instanceof JqError) continue;
          throw err;
        }
      }
    }
  }
}

/** Parse a leading field token: `.foo` is an index on the identity. */
function parseFieldPrefix(p, token) {
  const node = {
    kind: 'Index',
    target: { kind: 'Identity' },
    key: { kind: 'Literal', value: token.value },
  };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** Parse a trailing field token: `expr.foo`. */
function parseFieldPostfix(p, left, token) {
  const node = {
    kind: 'Index',
    target: left,
    key: { kind: 'Literal', value: token.value },
  };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/**
 * Parse a trailing string token: `expr."foo"`. A single plain part is a
 * literal key; interpolations become a Template key.
 */
function parseDotstring(p, left, token) {
  const parts = token.value;
  const key = parts.length === 1 && typeof parts[0] === 'string'
    ? { kind: 'Literal', value: parts[0] }
    : parseTemplate(p, token, (n) => n);
  const node = { kind: 'Index', target: left, key };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/**
 * Parse a trailing bracket: `expr[e]` is an Index, `expr[a:b]` is a Slice.
 * `.[ : ]` (both ends open) is a compile error — jq has no such form.
 */
function parseBracket(p, left, _token) {
  let from = null;
  let to = null;
  if (p.accept(':') !== null) {
    if (p.accept(']') === null) {
      to = p.parseQuery();
      p.expect(']');
    }
  } else {
    const first = p.parseQuery();
    if (p.accept(':') !== null) {
      from = first;
      if (p.accept(']') === null) {
        to = p.parseQuery();
        p.expect(']');
      }
    } else {
      p.expect(']');
      const node = { kind: 'Index', target: left, key: first };
      if (p.accept('?') !== null) node.optional = true;
      return node;
    }
  }
  if (from === null && to === null) p.fail('a slice needs at least one bound');
  const node = { kind: 'Slice', target: left, from, to };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

defineSyntax('prefix', 'field', parseFieldPrefix);
defineSyntax('postfix', 'field', parseFieldPostfix);
defineSyntax('postfix', 'dotstring', parseDotstring);
defineSyntax('postfix', '[', parseBracket);
defineNode('Index', evaluateIndex);
defineNode('Slice', evaluateSlice);

