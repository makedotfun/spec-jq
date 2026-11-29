// L06-access: `.foo`, `."foo"`, `.[e]` and slices `.[a:b]`, each optional with a `?` straight after it (DESIGN.md
// "The parser" step 3 and "Leaves"). The value rules are jq-1.8.2's jv_get and parse_slice (src/jv_aux.c) and
// jv_array_indexes (src/jv.c), ported from jq (MIT licence): an object by a string, an array by a number (truncated,
// a negative one counted from the end), an array by an array (the indices where it occurs), an array or a string by a
// {start, end} object (a slice, in code points for a string), null by a string, number or object (null), and anything
// else `Cannot index <type> with <type> (<key>)`. A slice `.[a:b]` is jv_get by the object {"start": a, "end": b},
// as jq's gen_slice_index builds it. The key (or the bounds, start outermost) runs before the term, so the key's
// outputs are outermost and the term's fastest, as jq's bytecode runs them.

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, newObject, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

const INT_MAX = 2147483647;
const INT_MIN = -2147483648;

// jq's jv_equal, for jv_array_indexes: same type and same value, members compared alike.
function same(a, b) {
  const type = typeOf(a);
  if (type !== typeOf(b)) return false;
  if (type === 'array') return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (type !== 'object') return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => hasKey(b, k) && same(a[k], b[k]));
}

// jv_array_indexes: each index of `a` where the elements of `b` start, in order.
function indexesOf(a, b) {
  const out = [];
  if (b.length === 0) return out;
  for (let i = 0; i < a.length; i++) {
    if (b.every((x, j) => i + j < a.length && same(a[i + j], x))) out.push(i);
  }
  return out;
}

// The element of array `a` at the number `key`, null outside it (jv_get's array case).
function arrayElement(a, key) {
  if (Number.isNaN(key)) return null;
  let idx = Math.trunc(Math.min(Math.max(key, INT_MIN), INT_MAX));
  if (idx < 0) idx += a.length;
  return idx >= 0 && idx < a.length ? a[idx] : null;
}

// parse_slice: the [start, end] of a {start, end} slice over a length `len`, or the error jq raises.
function sliceBounds(len, slice) {
  let from = hasKey(slice, 'start') ? slice.start : undefined;
  let to = hasKey(slice, 'end') ? slice.end : undefined;
  if (from === null) from = 0;
  if (to === null) to = len;
  if (typeof from !== 'number' || typeof to !== 'number') {
    throw new JqError('Array/string slice indices must be integers');
  }
  if (Number.isNaN(from)) from = 0;
  if (from < 0) from += len;
  if (from < 0) from = 0;
  if (from > len) from = len;
  const start = Math.trunc(from);
  if (Number.isNaN(to)) to = len;
  if (to < 0) to += len;
  if (to < 0) to = start;
  let end = Math.min(Math.trunc(Math.min(to, INT_MAX)), len);
  if (end < len && end < to) end += 1;
  return [start, Math.max(end, start)];
}

function sliceOf(value, slice) {
  if (Array.isArray(value)) {
    const [start, end] = sliceBounds(value.length, slice);
    return value.slice(start, end);
  }
  const chars = Array.from(value);
  const [start, end] = sliceBounds(chars.length, slice);
  return chars.slice(start, end).join('');
}

function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

/** jq's jv_get: `value` indexed by `key`, or a thrown JqError. */
export function indexValue(value, key) {
  const vt = typeOf(value);
  const kt = typeOf(key);
  if (vt === 'object' && kt === 'string') return hasKey(value, key) ? value[key] : null;
  if (vt === 'array' && kt === 'number') return arrayElement(value, key);
  if ((vt === 'array' || vt === 'string') && kt === 'object') return sliceOf(value, key);
  if (vt === 'array' && kt === 'array') return indexesOf(value, key);
  if (vt === 'null' && (kt === 'string' || kt === 'number' || kt === 'object')) return null;
  throw cannotIndex(value, key);
}

/** `.[from:to]` of `value` (each bound a value, null for an open end), or a thrown JqError. */
export function sliceValue(value, from, to) {
  return indexValue(value, sliceKey(from, to));
}

/**
 * The one output of an Index node whose target is the identity and whose key is a literal
 * string (`.name`, `."name"`): the input indexed by that key, with the node's optional form
 * dropping the indexing error the same way the general Index evaluation does. Shared by the
 * wave-4 Index refinements, which both reach this case on their hot path.
 */
export function* indexIdentityString(node, input) {
  try {
    yield indexValue(input, node.key.value);
  } catch (err) {
    if (!(node.optional && err instanceof JqError)) throw err;
  }
}

// The key jq's gen_slice_index builds for `.[from:to]`.
function sliceKey(from, to) {
  const slice = newObject();
  slice.start = from;
  slice.end = to;
  return slice;
}

// --- syntax ---------------------------------------------------------------------------------------------------------

function indexNode(p, target, key) {
  const node = { kind: 'Index', target, key };
  if (p.accept('?')) node.optional = true;
  return node;
}

function fieldNode(p, target, token) {
  return indexNode(p, target, { kind: 'Literal', value: token.value });
}

// After `[` (consumed): `e]`, `e:]`, `:e]` or `e:e]`, each with an optional `?`.
function parseBracket(p, target) {
  let from = null;
  if (!p.at(':')) {
    const key = p.parseQuery();
    if (!p.accept(':')) {
      p.expect(']');
      return indexNode(p, target, key);
    }
    from = key;
  } else {
    p.next();
    if (p.at(']')) p.fail('syntax error: a slice needs a bound');
  }
  const to = p.at(']') ? null : p.parseQuery();
  p.expect(']');
  const node = { kind: 'Slice', target, from, to };
  if (p.accept('?')) node.optional = true;
  return node;
}

defineSyntax('prefix', 'field', (p, token) => fieldNode(p, { kind: 'Identity' }, token));
defineSyntax('postfix', 'field', fieldNode);
defineSyntax('postfix', '[', (p, left) => parseBracket(p, left));
defineSyntax('postfix', 'dotstring', (p, left, token) => indexNode(p, left, parseTemplate(p, token, (node) => node)));

// --- evaluation -----------------------------------------------------------------------------------------------------

function* indexEach(node, input, env, key) {
  for (const value of evaluate(node.target, input, env)) {
    let out;
    try {
      out = indexValue(value, key);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    yield out;
  }
}

defineNode('Index', function* index(node, input, env) {
  for (const key of evaluate(node.key, input, env)) yield* indexEach(node, input, env, key);
});

const OPEN = [null];

defineNode('Slice', function* slice(node, input, env) {
  for (const from of node.from === null ? OPEN : evaluate(node.from, input, env)) {
    for (const to of node.to === null ? OPEN : evaluate(node.to, input, env)) {
      yield* indexEach(node, input, env, sliceKey(from, to));
    }
  }
});
