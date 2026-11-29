// L63-finites (claim group G07-ieee): the builtins isfinite, finites and normals. Its row is in DESIGN.md
// "Leaves". jq 1.8.2 (src/builtin.jq at tag jq-1.8.2) defines all three through the L62 predicates:
//   def isfinite: type == "number" and (isinfinite | not);
//   def finites: select(isfinite);
//   def normals: select(isnormal);
// so isfinite(nan) is true, and finites and normals pass their input through when the predicate holds and
// otherwise yield nothing: they select a value, they do not map over an array (DESIGN.md "Math": the
// predicates give false on a value that is not a number, and finites keeps nan).

import { defineBuiltin } from '../core/registry.js';
import { isInfinite, isNormal } from './ieee.js';

/** Whether `value` is finite in jq's sense: a number that is not infinite; NaN counts as finite. */
export function isFinite(value) {
  return typeof value === 'number' && !isInfinite(value);
}

/** The input when `predicate` holds of it, else no output: jq's select through a predicate. */
function* selectWhere(input, predicate) {
  if (predicate(input)) yield input;
}

defineBuiltin({ name: 'isfinite', arity: 0, fn: isFinite });
defineBuiltin({ name: 'finites', arity: 0, gen: (input) => selectWhere(input, isFinite) });
defineBuiltin({ name: 'normals', arity: 0, gen: (input) => selectWhere(input, isNormal) });
