// L06-access: access, `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null. Its row is in
// DESIGN.md "Leaves". The semantics are jq 1.8.2's jv_get and parse_slice (src/jv_aux.c at tag jq-1.8.2): an index
// runs its key on the term's input before the term, so the key's outputs are outermost and the term's fastest; a
// slice runs its start outermost, then its end, then the term. An optional step drops only its own error, the one
// the index or slice itself raises: an error of the term before it, or of the key or bounds, still propagates.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, objectOf, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

/** What jq raises for a slice bound that is neither a number nor null. */
const SLICE_ERROR = 'Array/string slice indices must be integers';
/** The largest int a C int holds, which jq clamps an index or bound to. */
const INT_MAX = 2147483647;

/** `Cannot index <type> with <type> (<value>)`, jq's jv_get message. */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${describe(key)}`);
}

/** `.name` at the start of a term: an index of the identity by that name. */
function parseFieldPrefix(p, token) {
  const node = { kind: 'Index', target: { kind: 'Identity' }, key: { kind: 'Literal', value: token.value } };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** `.name` after a term. */
function parseFieldPostfix(p, left, token) {
  const node = { kind: 'Index', target: left, key: { kind: 'Literal', value: token.value } };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** `."name"` after a term (or at its start, on the identity): the key is the string, interpolations included. */
function parseDotstring(p, left, token) {
  const node = { kind: 'Index', target: left, key: parseTemplate(p, token, (child) => child) };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/**
 * `.[e]`, `.[a:b]`, `.[a:]` and `.[:b]` after a term. The key and the bounds are whole queries, so `.[1,2]` and
 * `.[1|2]` read as their queries do; a slice with neither bound, `.[ :]`, is a compile error, as in jq.
 */
function parseBracket(p, left) {
  if (p.at(':')) {
    p.next();
    if (p.at(']')) p.fail('a slice needs at least one bound');
    const to = p.parseQuery();
    p.expect(']');
    const node = { kind: 'Slice', target: left, from: null, to };
    if (p.accept('?') !== null) node.optional = true;
    return node;
  }
  const first = p.parseQuery();
  if (p.at(':')) {
    p.next();
    const to = p.at(']') ? null : p.parseQuery();
    p.expect(']');
    const node = { kind: 'Slice', target: left, from: first, to };
    if (p.accept('?') !== null) node.optional = true;
    return node;
  }
  p.expect(']');
  const node = { kind: 'Index', target: left, key: first };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** Whether `a` and `b` are the same jq value (jv_equal): numbers by their double, objects by their keys. */
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const key of keys) {
      if (!hasKey(b, key) || !deepEqual(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

/** The indices at which `needle` occurs in `haystack` (jv_array_indexes): every start, overlaps included. */
function arrayIndexes(haystack, needle) {
  const out = [];
  if (needle.length === 0) return out;
  for (let i = 0; i < haystack.length; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (i + j >= haystack.length || !deepEqual(haystack[i + j], needle[j])) {
        match = false;
        break;
      }
    }
    if (match) out.push(i);
  }
  return out;
}

/** An array index by a number key (jv_get): NaN gives null, a fraction is cut, a negative wraps, the rest is null. */
function arrayNumberIndex(value, key) {
  if (Number.isNaN(key)) return null;
  let index = key;
  if (index < -INT_MAX - 1) index = -INT_MAX - 1;
  if (index > INT_MAX) index = INT_MAX;
  index = Math.trunc(index);
  if (index < 0) index += value.length;
  return index >= 0 && index < value.length ? value[index] : null;
}

/**
 * The start of jq's parse_slice on a value of length `len`: a null bound is 0, a bound that is not a number is
 * an error, and the value is cut down.
 */
function sliceStart(len, from) {
  if (from !== null && typeof from !== 'number') throw new JqError(SLICE_ERROR);
  let dstart = from === null ? 0 : from;
  if (Number.isNaN(dstart)) dstart = 0;
  if (dstart < 0) dstart += len;
  if (dstart < 0) dstart = 0;
  if (dstart > len) dstart = len;
  const start = dstart > INT_MAX ? INT_MAX : Math.trunc(dstart);
  return start === 0 ? 0 : start;
}

/** The end of jq's parse_slice, cut up where the start is cut down. */
function sliceEnd(len, to, start) {
  if (to !== null && typeof to !== 'number') throw new JqError(SLICE_ERROR);
  let dend = to === null ? len : to;
  if (Number.isNaN(dend)) dend = len;
  if (dend < 0) dend += len;
  if (dend < 0) dend = start;
  let end = dend > INT_MAX ? INT_MAX : Math.trunc(dend);
  if (end > len) end = len;
  if (end < len) end += end < dend ? 1 : 0;
  if (end < start) end = start;
  return end === 0 ? 0 : end;
}

/** The [start, end) of jq's parse_slice on a value of length `len`. */
function sliceBounds(len, from, to) {
  const start = sliceStart(len, from);
  return [start, sliceEnd(len, to, start)];
}

/** jq's `.[from:to]` on one value, `null` for an open end. */
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (Array.isArray(value) || typeof value === 'string') {
    const chars = Array.isArray(value) ? value : Array.from(value);
    const [start, end] = sliceBounds(chars.length, from, to);
    const cut = chars.slice(start, end);
    return Array.isArray(value) ? cut : cut.join('');
  }
  throw cannotIndex(value, objectOf([['start', from], ['end', to]]));
}

/** A slice object as an index key (jq's parse_slice): both bounds must be there. */
function sliceKeyValue(value, key) {
  if (!hasKey(key, 'start') || !hasKey(key, 'end')) throw new JqError(SLICE_ERROR);
  return sliceValue(value, key.start, key.end);
}

/** jq's `.[key]` on one value (an array key on an array gives the indices of that sub-array). */
export function indexValue(value, key) {
  if (isObject(value)) {
    if (typeof key === 'string') return hasKey(value, key) ? value[key] : null;
    throw cannotIndex(value, key);
  }
  if (Array.isArray(value)) {
    if (typeof key === 'number') return arrayNumberIndex(value, key);
    if (isObject(key)) return sliceKeyValue(value, key);
    if (Array.isArray(key)) return arrayIndexes(value, key);
    throw cannotIndex(value, key);
  }
  if (typeof value === 'string') {
    if (isObject(key)) return sliceKeyValue(value, key);
    throw cannotIndex(value, key);
  }
  if (value === null && (typeof key === 'string' || typeof key === 'number' || isObject(key))) return null;
  throw cannotIndex(value, key);
}

function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(node.target, input, env)) {
      let out;
      try {
        out = indexValue(target, key);
      } catch (err) {
        if (node.optional === true && err instanceof JqError) continue;
        throw err;
      }
      yield out;
    }
  }
}

function* evaluateSlice(node, input, env) {
  const froms = node.from === null ? [null] : evaluate(node.from, input, env);
  for (const from of froms) {
    const tos = node.to === null ? [null] : evaluate(node.to, input, env);
    for (const to of tos) {
      for (const target of evaluate(node.target, input, env)) {
        let out;
        try {
          out = sliceValue(target, from, to);
        } catch (err) {
          if (node.optional === true && err instanceof JqError) continue;
          throw err;
        }
        yield out;
      }
    }
  }
}

defineSyntax('prefix', 'field', parseFieldPrefix);
defineSyntax('postfix', 'field', parseFieldPostfix);
defineSyntax('postfix', '[', parseBracket);
defineSyntax('postfix', 'dotstring', parseDotstring);
defineNode('Index', evaluateIndex);
defineNode('Slice', evaluateSlice);
