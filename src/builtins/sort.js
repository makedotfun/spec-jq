// L40-sort (claim group G03-sorting): the builtins sort and sort_by(f), stable, by every output
// of f. Its row is in DESIGN.md "Leaves". jq-1.8.2 src/builtin.c f_sort and f_sort_by_impl with
// src/builtin.jq `def sort_by(f): _sort_by_impl(map([f]));` are the reference: sort sorts the
// elements themselves; sort_by first takes the keys `map([f])`, one array of f's outputs per element.

import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { checkSortImpl, keysOf, sortedObjects } from './sort/sort-keys.js';

function* sortGen(input) {
  if (!Array.isArray(input)) throw typeError(input, 'cannot be sorted, as it is not an array');
  yield sortedObjects(input, input);
}

function* sortByGen(input, args) {
  const keys = keysOf(input, args[0]);
  checkSortImpl(input, keys);
  yield sortedObjects(input, keys);
}

defineBuiltin({ name: 'sort', arity: 0, gen: sortGen });
defineBuiltin({ name: 'sort_by', arity: 1, gen: sortByGen });
