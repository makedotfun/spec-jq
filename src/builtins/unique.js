// L42-unique (claim group G03-sorting): the builtins unique and unique_by(f). Its row is in
// DESIGN.md "Leaves". jq-1.8.2 src/builtin.c f_unique and f_unique_by_impl with src/builtin.jq
// `def unique_by(f): _unique_by_impl(map([f]));` and src/jv_aux.c jv_unique are the reference:
// unique sorts the elements themselves and drops consecutive equal ones, keeping the first;
// unique_by first takes the keys `map([f])`, one array of f's outputs per element, then does the
// same by key.

import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { checkSortImpl, keysOf, uniquedObjects } from './sort/sort-keys.js';

function* uniqueGen(input) {
  if (!Array.isArray(input)) throw typeError(input, 'cannot be sorted, as it is not an array');
  yield uniquedObjects(input, input);
}

function* uniqueByGen(input, args) {
  const keys = keysOf(input, args[0]);
  checkSortImpl(input, keys);
  yield uniquedObjects(input, keys);
}

defineBuiltin({ name: 'unique', arity: 0, gen: uniqueGen });
defineBuiltin({ name: 'unique_by', arity: 1, gen: uniqueByGen });
