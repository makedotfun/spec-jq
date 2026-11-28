// L19-keys-has: the builtins keys, keys_unsorted, has(k) and in(xs) (DESIGN.md "Leaves").
// keys sorts an object's keys by code point, as jq does; keys_unsorted keeps the object's own order. has(k)
// answers whether k is a key of the input, and in(xs) the same question with the roles swapped: `k | in(xs)`
// is `xs | has(k)`. jq's messages for the wrong shapes are spelled out in full below.

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { hasKey, isObject, typeOf } from '../core/value.js';

/**
 * Compare two strings by Unicode code point, the order jq's keys come in (UTF-8 byte order, which is code
 * point order). JS's own `<` compares UTF-16 units, which puts an astral character before U+FFFF.
 */
function compareCodePoints(a, b) {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ac = a.codePointAt(i);
    const bc = b.codePointAt(j);
    if (ac !== bc) return ac < bc ? -1 : 1;
    i += ac > 0xffff ? 2 : 1;
    j += bc > 0xffff ? 2 : 1;
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

/** The keys of `value`: an array's indices, an object's keys sorted when `sorted`, jq's error otherwise. */
function keysOf(value, sorted) {
  if (Array.isArray(value)) return value.map((_, index) => index);
  if (isObject(value)) {
    const keys = Object.keys(value);
    if (sorted) keys.sort(compareCodePoints);
    return keys;
  }
  throw typeError(value, 'has no keys');
}

/**
 * Whether `key` is a key of `container`, as jq's has answers it: an object's key must be a string, an
 * array's a number (truncated toward zero, then in range), null has no key of any kind, and any other
 * container raises jq's message naming both types.
 */
function hasKeyOf(container, key) {
  if (isObject(container)) {
    if (typeof key !== 'string') throw new JqError(`Cannot check whether object has a ${typeOf(key)} key`);
    return hasKey(container, key);
  }
  if (Array.isArray(container)) {
    if (typeof key !== 'number') throw new JqError(`Cannot check whether array has a ${typeOf(key)} key`);
    const index = Math.trunc(key);
    return index >= 0 && index < container.length;
  }
  if (container === null) return false;
  throw new JqError(`Cannot check whether ${typeOf(container)} has a ${typeOf(key)} key`);
}

defineBuiltin({ name: 'keys', arity: 0, fn: (input) => keysOf(input, true) });
defineBuiltin({ name: 'keys_unsorted', arity: 0, fn: (input) => keysOf(input, false) });
defineBuiltin({ name: 'has', arity: 1, fn: (input, key) => hasKeyOf(input, key) });
defineBuiltin({ name: 'in', arity: 1, fn: (input, container) => hasKeyOf(container, input) });
