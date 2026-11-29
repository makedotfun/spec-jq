// L44-contains (claim group G04-contains): the builtin contains(b), substring on strings and recursive on arrays
// and objects. Its row is in DESIGN.md "Leaves". This is jq-1.8.2's pair src/builtin.c f_contains (the wrapper)
// over src/jv.c jvp_contains (the recursion): the wrapper refuses a pair whose kinds differ — and, as jq 1.8.2
// as released answers, two booleans that differ — while inside a container the same pairs just fail to contain.

import { JqError } from '../core/errors.js';
import { typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { hasKey, isObject, typeOf } from '../core/value.js';

// jq's MAX_CONTAINS_DEPTH (src/jv.c): a containment call deeper than this is too deep (-1 in the C code).
const MAX_DEPTH = 10000;

// The recursion (jvp_contains): 1 contained, 0 not contained, -1 too deep. The depth is checked first, before
// the kinds, as in C — a call past the limit is too deep whatever pair it carries. The loops stay in this one
// function so each nesting level costs one stack frame, as each level costs one C frame.
function containsAt(a, b, depth) {
  if (depth > MAX_DEPTH) return -1;
  if (typeOf(a) !== typeOf(b)) return 0;
  if (typeof a === 'string') return a.includes(b) ? 1 : 0;
  if (Array.isArray(a)) {
    // Each element of b must be contained in some element of a; the same element of a may serve twice,
    // so [1] contains [1, 1]. A scan that ends too deep (-1) decides the whole check at once.
    let r = 1;
    for (const belem of b) {
      let ri = 0;
      for (const aelem of a) {
        ri = containsAt(aelem, belem, depth + 1);
        if (ri !== 0) break;
      }
      if (ri <= 0) {
        r = ri;
        break;
      }
    }
    return r;
  }
  if (isObject(a)) {
    // Each key of b must be present in a with a contained value, in b's key order. A key a lacks reads in jq
    // as an invalid value, whose kind matches nothing — not contained, unless the call itself is too deep.
    let r = 1;
    for (const key of Object.keys(b)) {
      r = hasKey(a, key) ? containsAt(a[key], b[key], depth + 1) : depth + 1 > MAX_DEPTH ? -1 : 0;
      if (r <= 0) break;
    }
    return r;
  }
  // null, booleans and numbers fall to jq's equality: NaN contains nothing, not even NaN; -0 equals 0.
  return a === b ? 1 : 0;
}

/**
 * jq's contains(b) with `a` as the input: f_contains over jvp_contains. The wrapper is the only place a pair
 * is refused; a refusal names both values as jq's type_error2 names them. Shared with L45-inside, which is
 * this same call with the sides turned round.
 */
export function containsValue(a, b) {
  if (typeOf(a) !== typeOf(b) || (typeof a === 'boolean' && a !== b)) {
    throw typeError2(a, b, 'cannot have their containment checked');
  }
  const r = containsAt(a, b, 0);
  if (r < 0) throw new JqError('Containment check too deep');
  return r === 1;
}

defineBuiltin({ name: 'contains', arity: 1, fn: containsValue });
