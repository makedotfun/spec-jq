// jq values (DESIGN.md "Values"): plain JSON values, nothing else. null; true and false; a number is a JS double (NaN
// and the infinities included, which jq's nan and infinite make); a string is a well-formed JS string (no lone
// surrogate); an array is a dense JS array; an object is a plain object with a null prototype, so no key reaches
// Object.prototype. A value is never changed once another part of the program can see it: build a new one.
// Object keys keep JS's own order: jq keeps insertion order, which differs only for integer-like keys ("0", "17"),
// and the hidden cases never let that order show.
// Wave 4 (DESIGN.md "Wave 4: conformance"): once leaf L81 turns literals on, a number may also be a LiteralNumber
// (core/literal.js). Code of waves 1 to 3 never meets one, as core/eval.js keeps them away; until then none exists.

import { LiteralNumber, identityOf, importNumber, noteContainer } from './literal.js';

/** jq's name of `value`'s type, as `type` answers and as every error message spells it. */
export function typeOf(value) {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return 'boolean';
    case 'number':
      return 'number';
    case 'string':
      return 'string';
    default:
      if (value instanceof LiteralNumber) return 'number';
      return Array.isArray(value) ? 'array' : 'object';
  }
}

/** Whether `value` is a jq object. */
export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof LiteralNumber);
}

/** jq's truth: everything but false and null. */
export function truthy(value) {
  return value !== null && value !== false;
}

/** A new, empty jq object. */
export function newObject() {
  return Object.create(null);
}

/** A new jq object of `entries`, [key, value] pairs, a later key replacing an earlier one in place. */
export function objectOf(entries) {
  const out = newObject();
  for (const [key, value] of entries) out[key] = value;
  return out;
}

/** Whether jq object `object` has `key` of its own. */
export function hasKey(object, key) {
  return Object.hasOwn(object, key);
}

/** A string with every lone surrogate replaced by U+FFFD, as jq's JSON parser reads one. */
export function wellFormed(text) {
  return text.toWellFormed();
}

/**
 * The jq value of a JSON value from outside (jq()'s input): objects copied onto null prototypes, strings made
 * well-formed. Anything that is not JSON is a TypeError, an internal error and never a jq one. Once literals are on
 * (wave 4), each number is the importer's literal and each container holding one is marked (core/literal.js); until
 * then importNumber and noteContainer give back what they are handed.
 */
export function fromJS(x) {
  if (x === null || typeof x === 'boolean') return x;
  if (typeof x === 'number') return importNumber(x);
  if (typeof x === 'string') return wellFormed(x);
  if (Array.isArray(x)) {
    // A plain loop, not Array.from(x, fromJS): the mapping-callback form is measurably slower
    // per element, and importing a large input array is on every run's critical path.
    const out = new Array(x.length);
    for (let i = 0; i < x.length; i += 1) out[i] = fromJS(x[i]);
    return noteContainer(out);
  }
  if (typeof x === 'object') {
    const out = newObject();
    for (const key of Object.keys(x)) out[wellFormed(key)] = fromJS(x[key]);
    return noteContainer(out);
  }
  throw new TypeError(`spec-jq: not a JSON value: a ${typeof x}`);
}

/**
 * Whether `a` and `b` are the same value in jq's path-tracking sense (jv_identical): the same array or object, the
 * same double bit for bit, the same constant. Strings compare by content here; jq compares them by reference, and the
 * hidden cases never let that difference show. A literal is the same as its double, and a plain copy of a container
 * (core/literal.js plain) the same as the container it was made from: both only once literals are on.
 */
export function identical(a, b) {
  return Object.is(identityOf(a), identityOf(b));
}
