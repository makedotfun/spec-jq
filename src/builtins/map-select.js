// L20-map-select: the builtins map(f), select(f) and the type selectors arrays, objects, iterables, booleans,
// numbers, strings, nulls, values and scalars. Its row is in DESIGN.md "Leaves".
//
// map and select are `gen` builtins, not jq source, by necessity: jq defines them in builtin.jq as `[.[] | f]`
// and `if f then . else empty end`, but the array construction in map's body is ArrayCons (L08-collections),
// which has not landed in this tree — a body form would answer every map with L08's not-implemented error (a
// `[1]` filter throws it here). The gen form evaluates the filter closure directly and builds the result itself,
// which keeps the leaf on its stated parents (L12, L11) alone. The behaviour is jq's, checked against the
// binary: map iterates like `.[]` (objects give their values, anything else raises `Cannot iterate over ...`),
// and select runs one branch per output of its condition, as `if` does.

import { evaluate } from '../core/eval.js';
import { entriesOf } from '../eval/iterate.js';
import { defineBuiltin } from '../core/registry.js';
import { truthy, typeOf } from '../core/value.js';

/** map(f): the outputs of `f` on each element of the input, gathered into one fresh array. */
function* map(input, args) {
  const filter = args[0];
  const out = [];
  for (const [, element] of entriesOf(input)) {
    for (const value of evaluate(filter.node, element, filter.env)) out.push(value);
  }
  yield out;
}

/** select(f): the input, once for each output of `f` that is truthy, else no output. */
function* select(input, args) {
  const filter = args[0];
  for (const value of evaluate(filter.node, input, filter.env)) {
    if (truthy(value)) yield input;
  }
}

/** A type selector: the input when `test` holds of it, else no output. */
function selector(test) {
  return function* (input) {
    if (test(input)) yield input;
  };
}

defineBuiltin({ name: 'map', arity: 1, gen: map });
defineBuiltin({ name: 'select', arity: 1, gen: select });
defineBuiltin({ name: 'arrays', arity: 0, gen: selector((value) => typeOf(value) === 'array') });
defineBuiltin({ name: 'objects', arity: 0, gen: selector((value) => typeOf(value) === 'object') });
defineBuiltin({ name: 'iterables', arity: 0, gen: selector((value) => typeOf(value) === 'array' || typeOf(value) === 'object') });
defineBuiltin({ name: 'booleans', arity: 0, gen: selector((value) => typeOf(value) === 'boolean') });
defineBuiltin({ name: 'numbers', arity: 0, gen: selector((value) => typeOf(value) === 'number') });
defineBuiltin({ name: 'strings', arity: 0, gen: selector((value) => typeOf(value) === 'string') });
defineBuiltin({ name: 'nulls', arity: 0, gen: selector((value) => value === null) });
defineBuiltin({ name: 'values', arity: 0, gen: selector((value) => value !== null) });
defineBuiltin({ name: 'scalars', arity: 0, gen: selector((value) => typeOf(value) !== 'array' && typeOf(value) !== 'object') });
