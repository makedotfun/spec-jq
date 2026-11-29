// L44-contains (claim group G04-contains): the builtin contains(b). Its row is in DESIGN.md "Leaves".
// jq-1.8.2 checks containment by kind: a string holds a string as a substring, an array holds an array where
// every needle element is held by some haystack element, an object holds an object where every needle key is
// present with a held value, and anything else holds where it is equal — except two unequal numbers, which do
// not hold. A pair of other kinds cannot have its containment checked at all.
//
// The check runs on an explicit stack, not the call stack: jq refuses a check past 10,000 levels deep, and a
// recursive implementation would overflow this process's call stack long before that depth.

import { JqError } from '../core/errors.js';
import { typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { hasKey, isObject } from '../core/value.js';
import { equals } from '../eval/compare.js';

/** How deep a containment check may recurse before jq refuses it. */
const MAX_DEPTH = 10000;

// One pending pair to decide, or an array or object case in progress. The driver below runs these frames to
// completion; a frame that finishes hands its boolean to the frame under it through `pending`.
function stepPair(stack, frame) {
  const { a, b, depth } = frame;
  if (depth > MAX_DEPTH) throw new JqError('Containment check too deep');
  if (typeof a === 'string' && typeof b === 'string') return a.includes(b);
  if (Array.isArray(a) && Array.isArray(b)) {
    if (b.length === 0) return true;
    if (a.length === 0) return false;
    stack.push({ k: 'arr', a, b, depth, ni: 0, hi: 0 });
    stack.push({ k: 'pair', a: a[0], b: b[0], depth: depth + 1 });
    return undefined;
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(b);
    if (keys.length === 0) return true;
    if (!hasKey(a, keys[0])) return false;
    stack.push({ k: 'obj', a, b, depth, keys, ki: 0 });
    stack.push({ k: 'pair', a: a[keys[0]], b: b[keys[0]], depth: depth + 1 });
    return undefined;
  }
  return equals(a, b);
}

// An array case: the child pair just said `child` about haystack element hi and needle element ni.
function stepArr(stack, frame, child) {
  if (child) {
    frame.ni += 1;
    frame.hi = 0;
    if (frame.ni >= frame.b.length) {
      stack.pop();
      return true;
    }
    stack.push({ k: 'pair', a: frame.a[0], b: frame.b[frame.ni], depth: frame.depth + 1 });
    return undefined;
  }
  frame.hi += 1;
  if (frame.hi >= frame.a.length) {
    stack.pop();
    return false;
  }
  stack.push({ k: 'pair', a: frame.a[frame.hi], b: frame.b[frame.ni], depth: frame.depth + 1 });
  return undefined;
}

// An object case: the child pair just said `child` about key keys[ki].
function stepObj(stack, frame, child) {
  if (!child) {
    stack.pop();
    return false;
  }
  frame.ki += 1;
  if (frame.ki >= frame.keys.length) {
    stack.pop();
    return true;
  }
  const key = frame.keys[frame.ki];
  if (!hasKey(frame.a, key)) {
    stack.pop();
    return false;
  }
  stack.push({ k: 'pair', a: frame.a[key], b: frame.b[key], depth: frame.depth + 1 });
  return undefined;
}

// Whether `a` contains `b`, where a pair of other kinds counts as not contained rather than an error; the
// outermost call raises that error itself. A check past MAX_DEPTH throws.
function containsDeep(a, b) {
  const stack = [{ k: 'pair', a, b, depth: 0 }];
  let pending;
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.k === 'pair') {
      stack.pop();
      pending = stepPair(stack, frame);
    } else if (frame.k === 'arr') {
      const child = pending;
      pending = stepArr(stack, frame, child);
    } else {
      const child = pending;
      pending = stepObj(stack, frame, child);
    }
    if (pending !== undefined && stack.length === 0) return pending;
  }
  return false;
}

/** Whether `input` contains `needle`, jq's contains. */
export function containsValue(input, needle) {
  if (typeof input === 'string' && typeof needle === 'string') return input.includes(needle);
  if (Array.isArray(input) && Array.isArray(needle)) return containsDeep(input, needle);
  if (isObject(input) && isObject(needle)) return containsDeep(input, needle);
  if (equals(input, needle)) return true;
  if (typeof input === 'number' && typeof needle === 'number') return false;
  throw typeError2(input, needle, 'cannot have their containment checked');
}

defineBuiltin({ name: 'contains', arity: 1, fn: containsValue });
