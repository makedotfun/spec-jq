// L06-access: access, `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null, each optional
// with a `?` straight after it. Its row is in DESIGN.md "Leaves". The seed's stub is replaced whole: every parse
// function, node evaluator and shared export below is this leaf's own.

import { evaluate } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { describe } from '../core/messages.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { hasKey, isObject, objectOf, typeOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

/** jq's `Cannot index <value> with <key>` error, the key quoted as dumpTrunc writes it. */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${describe(key)}`);
}

/** One jq number `key` into an array: truncated toward zero, a negative one counted from the end. */
function arrayIndex(value, key) {
  const at = Math.trunc(key);
  const i = at < 0 ? at + value.length : at;
  return i >= 0 && i < value.length ? value[i] : null;
}

// indexValue(value, key): jq's `.[key]` on one value. A string key reads an object (null when absent); a number
// key reads an array; an object key is a slice (its `start` and `end`, an absent one no integer); an array key on
// an array gives [] (jq-1.8.2, probed: every array key on every array). Null takes a string, number or object key
// as null, and any other key as the error; a boolean or null key is always the error.
export function indexValue(value, key) {
  if (value === null) {
    if (typeof key === 'string' || typeof key === 'number' || isObject(key)) return null;
    throw cannotIndex(value, key);
  }
  if (typeof key === 'string') {
    if (isObject(value)) return hasKey(value, key) ? value[key] : null;
    throw cannotIndex(value, key);
  }
  if (typeof key === 'number') {
    if (Array.isArray(value)) return arrayIndex(value, key);
    throw cannotIndex(value, key);
  }
  if (Array.isArray(key)) {
    if (Array.isArray(value)) return [];
    throw cannotIndex(value, key);
  }
  if (isObject(key)) {
    if (Array.isArray(value) || typeof value === 'string') return sliceValue(value, key.start, key.end);
    throw cannotIndex(value, key);
  }
  throw cannotIndex(value, key);
}

/**
 * One bound of a slice over `len` items: a start floors, an end ceils (jq-1.8.2, probed over a sweep of
 * fractions: `.[0:1.5]` is `[10,20]`, `.[1.8:3]` is `[20,30]`), a negative bound counts from the end, then the
 * bound is clamped into the value.
 */
function sliceBound(bound, len, start) {
  let at = start ? Math.floor(bound) : Math.ceil(bound);
  if (bound < 0) at += len;
  if (at < 0) at = 0;
  if (at > len) at = len;
  return at;
}

// sliceValue(value, from, to): jq's `.[from:to]` on one value, `null` for an open end. A string slices by code
// point; a slice of anything but an array, a string or null is the `Cannot index` error naming the slice object.
export function sliceValue(value, from, to) {
  if (value === null) return null;
  if (Array.isArray(value) || typeof value === 'string') {
    if (from !== null && typeof from !== 'number') throw new JqError('Array/string slice indices must be integers');
    if (to !== null && typeof to !== 'number') throw new JqError('Array/string slice indices must be integers');
    const items = Array.isArray(value) ? value : Array.from(value);
    const start = from === null ? 0 : sliceBound(from, items.length, true);
    const end = to === null ? items.length : sliceBound(to, items.length, false);
    const cut = items.slice(start, end);
    return Array.isArray(value) ? cut : cut.join('');
  }
  throw cannotIndex(value, objectOf([['start', from], ['end', to]]));
}

/** One step of an Index node: its own error dropped when the step is optional, anything else rethrown. */
function* indexStep(node, target, key) {
  try {
    yield indexValue(target, key);
  } catch (err) {
    if (!node.optional || !(err instanceof JqError)) throw err;
  }
}

/** One step of a Slice node: its own error dropped when the step is optional, anything else rethrown. */
function* sliceStep(node, target, from, to) {
  try {
    yield sliceValue(target, from, to);
  } catch (err) {
    if (!node.optional || !(err instanceof JqError)) throw err;
  }
}

// An Index runs its key on the term's input before the term: the key's outputs are outermost, the term's fastest.
function* evaluateIndex(node, input, env) {
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(node.target, input, env)) {
      yield* indexStep(node, target, key);
    }
  }
}

// A Slice runs its bounds the same way, the start outermost, then the end, then the term; an open end is one null.
function* evaluateSlice(node, input, env) {
  const froms = node.from === null ? [null] : evaluate(node.from, input, env);
  const tos = node.to === null ? [null] : evaluate(node.to, input, env);
  for (const from of froms) {
    for (const to of tos) {
      for (const target of evaluate(node.target, input, env)) {
        yield* sliceStep(node, target, from, to);
      }
    }
  }
}

/** A node with `optional: true` when `?` follows it right away, else the node as it is. */
function maybeOptional(p, node) {
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

/** `.name` at the start of a term: an Index of the identity on the literal field name. */
function parseFieldPrefix(p, token) {
  return maybeOptional(p, {
    kind: 'Index',
    target: { kind: 'Identity' },
    key: { kind: 'Literal', value: token.value },
  });
}

/** `.name` after a term: an Index of the term on the literal field name. */
function parseFieldPostfix(p, left, token) {
  return maybeOptional(p, { kind: 'Index', target: left, key: { kind: 'Literal', value: token.value } });
}

/** `."name"`: an Index of the term on the string's Template node, so an interpolation reads as a key. */
function parseDotstring(p, left, token) {
  return maybeOptional(p, { kind: 'Index', target: left, key: parseTemplate(p, token, (node) => node) });
}

/** `.[e]` or `.[a:b]`: an Index or a Slice of the term, each bound a query (null for an open end). */
function parseBracket(p, left) {
  if (p.at(':')) {
    p.next();
    const to = p.at(']') ? null : p.parseQuery();
    p.expect(']');
    // `.[:]`: jq's grammar needs at least one bound, so an empty slice is a compile error.
    if (to === null) p.fail('a slice needs at least one bound');
    return maybeOptional(p, { kind: 'Slice', target: left, from: null, to });
  }
  const from = p.parseQuery();
  if (p.at(':')) {
    p.next();
    const to = p.at(']') ? null : p.parseQuery();
    p.expect(']');
    return maybeOptional(p, { kind: 'Slice', target: left, from, to });
  }
  p.expect(']');
  return maybeOptional(p, { kind: 'Index', target: left, key: from });
}

defineSyntax('prefix', 'field', parseFieldPrefix);
defineSyntax('postfix', 'field', parseFieldPostfix);
defineSyntax('postfix', '[', parseBracket);
defineSyntax('postfix', 'dotstring', parseDotstring);
defineNode('Index', evaluateIndex);
defineNode('Slice', evaluateSlice);
