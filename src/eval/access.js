// L06-access: access, `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null. Its row is in
// DESIGN.md "Leaves". `.foo` is an Index on the identity with a literal key; `.[e]` indexes with whatever `e`
// evaluates to; `.[a:b]` slices, either bound open. A `?` straight after the access makes it optional: an error
// of the access itself is swallowed for that pair, and the next pair still runs.

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, objectOf, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

/**
 * takeOptional(p, node): the Index or Slice node with `optional` set when a `?` follows it at once. The index,
 * slice and iterate leaves take their own `?`; a `?` after anything else is L15-try's.
 */
function takeOptional(p, node) {
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** parseFieldPrefix(p, token): `.foo` at the start of a term: an Index on the identity with a literal key. */
function parseFieldPrefix(p, token) {
  return takeOptional(p, {
    kind: 'Index',
    target: { kind: 'Identity' },
    key: { kind: 'Literal', value: token.value },
  });
}

/** parseFieldPostfix(p, left, token): `expr.foo`: an Index on `left` with a literal key. */
function parseFieldPostfix(p, left, token) {
  return takeOptional(p, { kind: 'Index', target: left, key: { kind: 'Literal', value: token.value } });
}

/**
 * parseDotstring(p, left, token): `expr."s"` and, at the start of a term, `."s"`: an Index on `left` whose key
 * is the string's Template, so an interpolation in it is evaluated like any string's.
 */
function parseDotstring(p, left, token) {
  return takeOptional(p, { kind: 'Index', target: left, key: parseTemplate(p, token, (node) => node) });
}

/**
 * parseBracket(p, left, _token): `expr[...]`: `.[e]` is an Index with the key `e`; `.[a:b]` is a Slice, either
 * bound a node or null for an open end. A comma inside is a Comma node, as jq reads it: `.[1,2:3]` slices with
 * the from `1,2` and the to `3`.
 */
function parseBracket(p, left, _token) {
  let from = null;
  let to = null;
  let slice = false;
  if (p.accept(':') !== null) {
    slice = true;
  } else {
    from = p.parseQuery();
    if (p.accept(':') !== null) slice = true;
  }
  if (slice) {
    if (!p.at(']')) to = p.parseQuery();
    if (from === null && to === null) p.fail('a slice needs at least one bound');
    p.expect(']');
    return takeOptional(p, { kind: 'Slice', target: left, from, to });
  }
  p.expect(']');
  return takeOptional(p, { kind: 'Index', target: left, key: from });
}

defineSyntax('prefix', 'field', parseFieldPrefix);
defineSyntax('postfix', 'field', parseFieldPostfix);
defineSyntax('postfix', '[', parseBracket);
defineSyntax('postfix', 'dotstring', parseDotstring);
defineNode('Index', evaluateIndex);
defineNode('Slice', evaluateSlice);

/**
 * cannotIndex(value, key): jq's `Cannot index <type> with <type> (<key>)`, the key quoted as dumpTrunc writes
 * it (jv_get's `Cannot index %s with %s (%s)`).
 */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

/**
 * deepEqual(a, b): jq's jv_equal on two values: numbers by value, strings by content, arrays and objects
 * element by element and key by key. (-0 equals 0, as `===` has it; NaN cannot appear before L10.)
 */
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  if (isObject(a)) {
    if (!isObject(b)) return false;
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const k of keys) if (!hasKey(b, k) || !deepEqual(a[k], b[k])) return false;
    return true;
  }
  return false;
}

/**
 * arrayKeyIndices(value, key): an array key on an array, jq's `indices` of the key in the value: every start
 * position where `key` occurs as a contiguous sub-array, overlapping starts included, an empty key giving [].
 */
function arrayKeyIndices(value, key) {
  const out = [];
  if (key.length === 0) return out;
  for (let i = 0; i + key.length <= value.length; i++) {
    let match = true;
    for (let j = 0; j < key.length; j++) {
      if (!deepEqual(value[i + j], key[j])) {
        match = false;
        break;
      }
    }
    if (match) out.push(i);
  }
  return out;
}

/**
 * indexValue(value, key): jq's `.[key]` on one value, dispatched on the key's type, as jv_get does it. A
 * string key: null gives null, an object looks it up (missing is null). A number key: null gives null, an
 * array takes it, truncated toward zero, a negative one counted from the end, out of range giving null. An
 * array key: an array gives the indices where the key occurs as a sub-array. An object key: null gives null,
 * an array or a string is sliced by its `start` and `end` (a missing bound is not a number, so it raises
 * `Array/string slice indices must be integers`). Anything else is jq's `Cannot index` error; null and
 * boolean keys never take the null shortcut, so they raise even on null.
 */
export function indexValue(value, key) {
  if (typeof key === 'string') {
    if (value === null) return null;
    if (isObject(value)) return hasKey(value, key) ? value[key] : null;
    throw cannotIndex(value, key);
  }
  if (typeof key === 'number') {
    if (value === null) return null;
    if (Array.isArray(value)) {
      let index = Math.trunc(key);
      if (Number.isNaN(index)) return null;
      if (index < 0) index += value.length;
      if (index < 0 || index >= value.length) return null;
      return value[index];
    }
    throw cannotIndex(value, key);
  }
  if (Array.isArray(key)) {
    if (Array.isArray(value)) return arrayKeyIndices(value, key);
    throw cannotIndex(value, key);
  }
  if (isObject(key)) {
    if (value === null) return null;
    if (Array.isArray(value) || typeof value === 'string') {
      const from = hasKey(key, 'start') ? key.start : undefined;
      const to = hasKey(key, 'end') ? key.end : undefined;
      return sliceValue(value, from, to);
    }
    throw cannotIndex(value, key);
  }
  throw cannotIndex(value, key);
}

/**
 * sliceBound(bound, length, isStart): a slice bound as an index into a value of `length`: null is the open end
 * (0 for the start, the length for the end); a number is floored for the start and ceiled for the end, then a
 * negative one counted from the end, the whole clamped into [0, length].
 */
function sliceBound(bound, length, isStart) {
  if (bound === null) return isStart ? 0 : length;
  const n = isStart ? Math.floor(bound) : Math.ceil(bound);
  if (n < 0) return Math.max(0, length + n);
  return Math.min(length, n);
}

/**
 * sliceValue(value, from, to): jq's `.[from:to]` on one value, `null` for an open end. Null takes any slice and
 * gives null. An array or a string is sliced by code points (a string's length counts code points, as jq's
 * does); a bound that is neither a number nor null is `Array/string slice indices must be integers`. Any other
 * value is `Cannot index <type> with object ({"start":<from>,"end":<to>})`, the bounds as jq passes them.
 */
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (!Array.isArray(value) && typeof value !== 'string') {
    throw new JqError(
      `Cannot index ${typeOf(value)} with object (${dumpTrunc(objectOf([['start', from], ['end', to]]))})`,
    );
  }
  if ((from !== null && typeof from !== 'number') || (to !== null && typeof to !== 'number')) {
    throw new JqError('Array/string slice indices must be integers');
  }
  const points = Array.isArray(value) ? value : Array.from(value);
  const start = sliceBound(from, points.length, true);
  const end = sliceBound(to, points.length, false);
  if (start >= end) return Array.isArray(value) ? [] : '';
  if (Array.isArray(value)) return points.slice(start, end);
  return points.slice(start, end).join('');
}

/**
 * tryAccess(node, run): the outputs of `run` for one pair, swallowing the access's own error when the node is
 * optional. Errors of the key, the bounds or the target are raised before `run` is called, so they are never
 * swallowed: only the access itself is optional, as jq's `?` has it.
 */
function* tryAccess(node, run) {
  if (!node.optional) {
    yield* run();
    return;
  }
  try {
    yield* run();
  } catch (e) {
    if (!(e instanceof JqError)) throw e;
  }
}

/**
 * evaluateIndex(node, input, env): the outputs of an Index node. The key runs on the node's input before the
 * target, so the key's outputs are outermost and the target's fastest, as jq's bytecode does.
 */
function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(node.target, input, env)) {
      yield* tryAccess(node, function* atPair() {
        yield indexValue(target, key);
      });
    }
  }
}

/**
 * evaluateSlice(node, input, env): the outputs of a Slice node. The start bound runs first and outermost, the
 * end bound next, the target fastest; an open bound is one null output.
 */
function* evaluateSlice(node, input, env) {
  const froms = node.from === null ? [null] : evaluate(node.from, input, env);
  for (const from of froms) {
    // A fresh generator for the end bound on every start: an iterable is spent once it is read.
    const tos = node.to === null ? [null] : evaluate(node.to, input, env);
    for (const to of tos) {
      for (const target of evaluate(node.target, input, env)) {
        yield* tryAccess(node, function* atPair() {
          yield sliceValue(target, from, to);
        });
      }
    }
  }
}
