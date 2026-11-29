// G03-sorting (L40-sort, L41-group-by, L42-unique, L43-min-max): the shared ordering work of the
// sorting leaves. jq-1.8.2 src/builtin.jq (sort_by, group_by, unique_by, min_by, max_by), src/builtin.c
// (sort, unique, min, max, minmax_by) and src/jv_aux.c (jv_sort, jv_group, jv_unique, sort_items) are
// the reference; DESIGN.md "Leaves" names the leaves and "Errors" the message shapes.
//
// The _by builtins first take the keys `map([f])`: one array of f's outputs per element, in order. Then
// the _impl check runs, then the sort (stable, by key, ties by the element's index), and the grouping,
// deduping or min/max reads the sorted pairs. `sort` and `unique` take the elements themselves as keys;
// `min` and `max` take the input as both values and keys.

import { evaluate } from '../../core/eval.js';
import { typeError2 } from '../../core/messages.js';
import { compare, equals } from '../../eval/compare.js';
import { entriesOf } from '../../eval/iterate.js';

/** The keys `map([f])`: for each element of `input`, the array of f's outputs, in order. */
export function keysOf(input, closure) {
  const keys = [];
  for (const [, value] of entriesOf(input)) keys.push([...evaluate(closure.node, value, closure.env)]);
  return keys;
}

/** The _impl check of sort_by, group_by and unique_by: both arrays, of the same length. */
export function checkSortImpl(input, keys) {
  if (!Array.isArray(input) || !Array.isArray(keys) || input.length !== keys.length) {
    throw typeError2(input, keys, 'cannot be sorted, as they are not both arrays');
  }
}

/** The _impl check of min_by and max_by (and of min and max, with keys the input itself). */
export function checkMinmaxImpl(values, keys) {
  if (!Array.isArray(values) || !Array.isArray(keys)) {
    throw typeError2(values, keys, 'cannot be iterated over');
  }
  if (values.length !== keys.length) throw typeError2(values, keys, 'have wrong length');
}

/**
 * The (object, key) pairs sorted by key, ties by the element's index, so the sort is stable
 * (jv_aux.c sort_items, sort_cmp). `compare` throws JqError('Comparison too deep') past its depth.
 */
export function sortedByKeys(objects, keys) {
  const entries = objects.map((object, index) => ({ object, key: keys[index], index }));
  entries.sort((a, b) => {
    const r = compare(a.key, b.key);
    return r !== 0 ? r : a.index - b.index;
  });
  return entries;
}

/** The sorted objects, as one array. */
export function sortedObjects(objects, keys) {
  return sortedByKeys(objects, keys).map((entry) => entry.object);
}

/** The groups of consecutive entries with equal keys, in sorted key order (jv_aux.c jv_group). */
export function groupedObjects(objects, keys) {
  const entries = sortedByKeys(objects, keys);
  const groups = [];
  let current = null;
  let currentKey = null;
  for (const entry of entries) {
    if (current !== null && equals(currentKey, entry.key)) {
      current.push(entry.object);
    } else {
      if (current !== null) groups.push(current);
      current = [entry.object];
      currentKey = entry.key;
    }
  }
  if (current !== null) groups.push(current);
  return groups;
}

/** The sorted objects with consecutive equal keys dropped, keeping the first (jv_aux.c jv_unique). */
export function uniquedObjects(objects, keys) {
  const entries = sortedByKeys(objects, keys);
  const out = [];
  let currentKey = null;
  let first = true;
  for (const entry of entries) {
    if (first || !equals(currentKey, entry.key)) {
      out.push(entry.object);
      currentKey = entry.key;
      first = false;
    }
  }
  return out;
}

/**
 * The element whose key is least (isMin) or greatest (!isMin). Ties keep the first for min and the
 * last for max: min updates only on a strictly smaller key, max on a greater-or-equal one
 * (builtin.c minmax_by: `(cmp < 0) == (is_min == 1)`).
 */
export function minmaxBy(values, keys, isMin) {
  let ret = values[0];
  let retKey = keys[0];
  for (let i = 1; i < values.length; i += 1) {
    if ((compare(keys[i], retKey) < 0) === isMin) {
      ret = values[i];
      retKey = keys[i];
    }
  }
  return ret;
}
