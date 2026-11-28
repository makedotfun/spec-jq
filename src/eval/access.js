// L06-access: access, `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null, exactly as
// jq 1.8.2 does them (DESIGN.md "Leaves"). An index runs its key on the term's input before the term, so the
// key's outputs are outermost and the term's fastest; a slice runs its bounds the same way, the start outermost.
// A `?` straight after an index, a slice or a dotstring drops only that step's own error.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { dumpTrunc } from '../core/dump.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, objectOf, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

/** `Cannot index <type> with <type> (<key>)`, jq's jv_get message, the key quoted as dumpTrunc writes it. */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

/** jq's message for a slice bound that is neither null nor a number, on an array or a string. */
function sliceIndicesError() {
  return new JqError('Array/string slice indices must be integers');
}

/** Whether `a` and `b` are equal the way jq compares values (numbers by value, objects by their keys). */
function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) if (!hasKey(b, key) || !deepEqual(a[key], b[key])) return false;
  return true;
}

/** One array element by a number key: the number truncated toward zero, negative wrapping, out of range null. */
function arrayIndex(value, key) {
  if (Number.isNaN(key) || key === Infinity || key === -Infinity) return null;
  let index = Math.trunc(key);
  if (index < 0) index += value.length;
  if (index < 0 || index >= value.length) return null;
  return value[index];
}

/** The starts at which `key` occurs in `value` as a contiguous sub-array (jq's array-by-array index). */
function subArrayIndices(value, key) {
  const found = [];
  if (key.length === 0) return found;
  for (let start = 0; start + key.length <= value.length; start += 1) {
    let match = true;
    for (let i = 0; i < key.length; i += 1) {
      if (!deepEqual(value[start + i], key[i])) {
        match = false;
        break;
      }
    }
    if (match) found.push(start);
  }
  return found;
}

/**
 * One slice bound as an index into a value of `length`: a null or NaN bound is the open end, an infinite bound
 * the far end, a negative bound counts back from the end; the start is floored, the end ceiled, then clamped.
 */
function sliceBound(bound, length, isStart) {
  if (bound === null || Number.isNaN(bound)) return isStart ? 0 : length;
  if (bound === Infinity) return length;
  if (bound === -Infinity) return 0;
  const shifted = bound < 0 ? bound + length : bound;
  const index = isStart ? Math.floor(shifted) : Math.ceil(shifted);
  if (index <= 0) return 0;
  if (index >= length) return length;
  return index;
}

/** An object key on an array or a string: a slice, once both of its ends are present. */
function sliceFromObject(value, key) {
  if (!hasKey(key, 'start') || !hasKey(key, 'end')) throw sliceIndicesError();
  return sliceValue(value, key.start, key.end);
}

// indexValue(value, key): jq's `.[key]` on one value (an array key on an array gives the indices of that sub-array,
// an object key on an array or a string is a slice, and a null value gives null for a string, number or object key).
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
    if (Array.isArray(key)) return subArrayIndices(value, key);
    if (isObject(key)) return sliceFromObject(value, key);
    throw cannotIndex(value, key);
  }
  if (typeof value === 'string') {
    if (isObject(key)) return sliceFromObject(value, key);
    throw cannotIndex(value, key);
  }
  throw cannotIndex(value, key);
}

// sliceValue(value, from, to): jq's `.[from:to]` on one value, `null` for an open end. A null value gives null
// whatever the bounds; any other value that is neither an array nor a string reports the slice as an object key.
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (Array.isArray(value) || typeof value === 'string') {
    if ((from !== null && typeof from !== 'number') || (to !== null && typeof to !== 'number')) {
      throw sliceIndicesError();
    }
    const length = Array.isArray(value) ? value.length : Array.from(value).length;
    const start = sliceBound(from, length, true);
    const end = sliceBound(to, length, false);
    if (Array.isArray(value)) return value.slice(start, end);
    return Array.from(value).slice(start, end).join('');
  }
  const slice = objectOf([['start', from], ['end', to]]);
  throw new JqError(`Cannot index ${typeOf(value)} with object (${dumpTrunc(slice)})`);
}

function indexNode(target, key, p) {
  const node = { kind: 'Index', target, key };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

function sliceNode(target, from, to, p) {
  const node = { kind: 'Slice', target, from, to };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

// `.foo` at the start of a term: an Index of the identity by the literal field name.
function parseFieldPrefix(p, token) {
  return indexNode({ kind: 'Identity' }, { kind: 'Literal', value: token.value }, p);
}

// `.foo` after a term: an Index of that term by the literal field name.
function parseFieldPostfix(p, left, token) {
  return indexNode(left, { kind: 'Literal', value: token.value }, p);
}

// `."foo"` (and `."a\(...)"`): an Index by the string template, so an interpolation is evaluated as a key.
function parseDotstring(p, left, token) {
  return indexNode(left, parseTemplate(p, token, (node) => node), p);
}

// `.[e]` and `.[a:b]` after a term: `:` marks a slice, whose ends may be open but not both (`.[:]` is a
// compile error, as in jq); a missing start is read as an open start before the first bound is parsed.
function parseBracket(p, left) {
  if (p.at(':')) {
    p.next();
    if (p.at(']')) p.fail('a slice needs at least one bound');
    const to = p.parseQuery();
    p.expect(']');
    return sliceNode(left, null, to, p);
  }
  const first = p.parseQuery();
  if (p.at(':')) {
    p.next();
    const to = p.at(']') ? null : p.parseQuery();
    p.expect(']');
    return sliceNode(left, first, to, p);
  }
  p.expect(']');
  return indexNode(left, first, p);
}

function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(node.target, input, env)) {
      try {
        yield indexValue(target, key);
      } catch (error) {
        if (!node.optional || !(error instanceof JqError)) throw error;
      }
    }
  }
}

function* evaluateSlice(node, input, env) {
  const froms = node.from === null ? [null] : evaluate(node.from, input, env);
  for (const from of froms) {
    const tos = node.to === null ? [null] : evaluate(node.to, input, env);
    for (const to of tos) {
      for (const target of evaluate(node.target, input, env)) {
        try {
          yield sliceValue(target, from, to);
        } catch (error) {
          if (!node.optional || !(error instanceof JqError)) throw error;
        }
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
