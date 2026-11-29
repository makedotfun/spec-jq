// L64-math-rounding: the builtins floor, ceil, round, trunc, rint, nearbyint, fabs, sqrt, cbrt and abs. Its row is in
// DESIGN.md "Leaves", and what jq-1.8.2 answers where the manual is silent is in DESIGN.md "Wave 3: what jq-1.8.2
// answers" (Math): `round` rounds half away from zero, `rint` and `nearbyint` half to even, `abs` is
// `if . < 0 then -. else . end`, and every one of these but `abs` raises `<type> (<value>) number required` for an
// input that is not a number. A NaN input stays NaN (jq writes it null) and an infinite one stays infinite (jq
// writes it the largest double), as the shared dump does.

import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { negate } from '../eval/additive.js';
import { compare } from '../eval/compare.js';

/** The number `value` must be, or the JqError jq raises for one that is not. */
function needNumber(value) {
  if (typeof value !== 'number') throw typeError(value, 'number required');
  return value;
}

/** Half away from zero: jq's round. Math.round rounds half toward +Infinity, so take the sign outside. */
function roundHalfAway(x) {
  return Math.sign(x) * Math.round(Math.abs(x));
}

/** Half to even: jq's rint and nearbyint. A zero result keeps the input's sign: rint(-0.5) and rint(-0.002) are -0, as C's rint answers. */
function roundHalfEven(x) {
  if (!Number.isFinite(x)) return x;
  const floored = Math.floor(x);
  const diff = x - floored;
  let result;
  if (diff < 0.5) result = floored;
  else if (diff > 0.5) result = floored + 1;
  else result = floored % 2 === 0 ? floored : floored + 1;
  return result === 0 ? (x < 0 || Object.is(x, -0) ? -0 : 0) : result;
}

/** `abs` is `if . < 0 then -. else . end`: it keeps -0 and every value that does not sort below 0, and `negate` raises `cannot be negated` for null and booleans, which do sort below 0. */
function absolute(value) {
  return compare(value, 0) < 0 ? negate(value) : value;
}

defineBuiltin({ name: 'floor', arity: 0, fn: (input) => Math.floor(needNumber(input)) });
defineBuiltin({ name: 'ceil', arity: 0, fn: (input) => Math.ceil(needNumber(input)) });
defineBuiltin({ name: 'round', arity: 0, fn: (input) => roundHalfAway(needNumber(input)) });
defineBuiltin({ name: 'trunc', arity: 0, fn: (input) => Math.trunc(needNumber(input)) });
defineBuiltin({ name: 'rint', arity: 0, fn: (input) => roundHalfEven(needNumber(input)) });
defineBuiltin({ name: 'nearbyint', arity: 0, fn: (input) => roundHalfEven(needNumber(input)) });
defineBuiltin({ name: 'fabs', arity: 0, fn: (input) => Math.abs(needNumber(input)) });
defineBuiltin({ name: 'sqrt', arity: 0, fn: (input) => Math.sqrt(needNumber(input)) });
defineBuiltin({ name: 'cbrt', arity: 0, fn: (input) => Math.cbrt(needNumber(input)) });
defineBuiltin({ name: 'abs', arity: 0, fn: absolute });
