// L62-ieee (claim group G07-ieee): the builtins infinite, nan, isinfinite, isnan and isnormal. Its row is in
// DESIGN.md "Leaves". jq 1.8.2 (src/builtin.c at tag jq-1.8.2) implements the three predicates in C over the
// number value, each false on a value that is not a number (DESIGN.md "Math"): isinfinite over isinf, isnan
// over isnan, isnormal over C's isnormal, so -0, subnormals, infinities and NaN are all not normal. infinite
// and nan are the two non-finite numbers themselves. The predicates are exported: L63-finites defines its
// builtins through them.

import { defineBuiltin } from '../core/registry.js';

/** Whether `value` is an infinite number, +infinite or -infinite; false on anything else. */
export function isInfinite(value) {
  return typeof value === 'number' && (value === Infinity || value === -Infinity);
}

/** Whether `value` is NaN; false on anything else. */
export function isNan(value) {
  return typeof value === 'number' && Number.isNaN(value);
}

/** The smallest positive normal double (2.2250738585072014e-308): every nonzero double smaller than this in
 *  magnitude is subnormal. (Number.MIN_VALUE is 5e-324, the smallest subnormal, not this.) */
const MIN_NORMAL = 2.2250738585072014e-308;

/** Whether `value` is a normal double: finite, nonzero, and no smaller in magnitude than the smallest normal
 *  double; C's isnormal, which JS has no native check for. */
export function isNormal(value) {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0 && Math.abs(value) >= MIN_NORMAL;
}

defineBuiltin({ name: 'infinite', arity: 0, fn: () => Infinity });
defineBuiltin({ name: 'nan', arity: 0, fn: () => NaN });
defineBuiltin({ name: 'isinfinite', arity: 0, fn: isInfinite });
defineBuiltin({ name: 'isnan', arity: 0, fn: isNan });
defineBuiltin({ name: 'isnormal', arity: 0, fn: isNormal });
