// L41-group-by (claim group G03-sorting): the builtin group_by(f). Its row is in DESIGN.md
// "Leaves". jq-1.8.2 src/builtin.jq `def group_by(f): _group_by_impl(map([f]));` with src/builtin.c
// f_group_by_impl and src/jv_aux.c jv_group are the reference: the keys `map([f])`, one array of f's
// outputs per element, then the elements sorted by key and grouped by consecutive equal keys.

import { defineBuiltin } from '../core/registry.js';
import { checkSortImpl, groupedObjects, keysOf } from './sort/sort-keys.js';

function* groupByGen(input, args) {
  const keys = keysOf(input, args[0]);
  checkSortImpl(input, keys);
  yield groupedObjects(input, keys);
}

defineBuiltin({ name: 'group_by', arity: 1, gen: groupByGen });
