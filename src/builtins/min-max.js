// L43-min-max (claim group G03-sorting): the builtins min, max, min_by(f) and max_by(f). Its row
// is in DESIGN.md "Leaves". jq-1.8.2 src/builtin.c f_min, f_max, f_min_by_impl, f_max_by_impl and
// minmax_by with src/builtin.jq `def min_by(f): _min_by_impl(map([f]));` (and max_by likewise) are
// the reference: min and max take the input as both values and keys; min_by and max_by first take
// the keys `map([f])`, one array of f's outputs per element. An empty array answers null. Ties keep
// the first element for min and the last for max.

import { defineBuiltin } from '../core/registry.js';
import { checkMinmaxImpl, keysOf, minmaxBy } from './sort/sort-keys.js';

function* minGen(input) {
  checkMinmaxImpl(input, input);
  if (input.length === 0) {
    yield null;
    return;
  }
  yield minmaxBy(input, input, true);
}

function* maxGen(input) {
  checkMinmaxImpl(input, input);
  if (input.length === 0) {
    yield null;
    return;
  }
  yield minmaxBy(input, input, false);
}

function* minByGen(input, args) {
  const keys = keysOf(input, args[0]);
  checkMinmaxImpl(input, keys);
  if (input.length === 0) {
    yield null;
    return;
  }
  yield minmaxBy(input, keys, true);
}

function* maxByGen(input, args) {
  const keys = keysOf(input, args[0]);
  checkMinmaxImpl(input, keys);
  if (input.length === 0) {
    yield null;
    return;
  }
  yield minmaxBy(input, keys, false);
}

defineBuiltin({ name: 'min', arity: 0, gen: minGen });
defineBuiltin({ name: 'max', arity: 0, gen: maxGen });
defineBuiltin({ name: 'min_by', arity: 1, gen: minByGen });
defineBuiltin({ name: 'max_by', arity: 1, gen: maxByGen });
