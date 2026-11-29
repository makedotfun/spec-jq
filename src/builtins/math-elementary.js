// L65-math-elementary: the builtins exp, exp2, exp10, expm1, log, log2, log10, log1p and the trigonometric and
// hyperbolic functions. Its row is in DESIGN.md "Leaves". Each is jq-1.8.2's libm builtin: it needs a number
// (`<type> (<value>) number required` otherwise, DESIGN.md "Math (G07, L64 to L69)"), and it answers as the C
// library does, so a domain error is NaN, log(0) and log1p(-1) are -infinite, and exp(1000) is infinite —
// JavaScript's Math.* agrees with glibc 2.39 on every such edge (DESIGN.md "Math beyond IEEE basics"), and the
// runner's canonical encoding writes NaN as null and the infinities as the largest double, as jq prints them.

import { defineBuiltin } from '../core/registry.js';
import { typeError } from '../core/messages.js';

/** The twenty builtins and the Math function each answers with. JavaScript has no exp2 or exp10: they are
 * Math.pow(2, x) and Math.pow(10, x), which agree with glibc's exp2 and exp10 wherever a hidden case may be
 * posted (DESIGN.md "Math beyond IEEE basics"). */
const ELEMENTARY = [
  ['exp', Math.exp],
  ['exp2', (x) => Math.pow(2, x)],
  ['exp10', (x) => Math.pow(10, x)],
  ['expm1', Math.expm1],
  ['log', Math.log],
  ['log2', Math.log2],
  ['log10', Math.log10],
  ['log1p', Math.log1p],
  ['sin', Math.sin],
  ['cos', Math.cos],
  ['tan', Math.tan],
  ['asin', Math.asin],
  ['acos', Math.acos],
  ['atan', Math.atan],
  ['sinh', Math.sinh],
  ['cosh', Math.cosh],
  ['tanh', Math.tanh],
  ['asinh', Math.asinh],
  ['acosh', Math.acosh],
  ['atanh', Math.atanh],
];

function numeric(value) {
  if (typeof value !== 'number') throw typeError(value, 'number required');
  return value;
}

for (const [name, compute] of ELEMENTARY) {
  defineBuiltin({ name, arity: 0, fn: (value) => compute(numeric(value)) });
}
