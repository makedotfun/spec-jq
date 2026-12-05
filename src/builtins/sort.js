// L40-sort (claim group G03-sorting): the builtins sort and sort_by(f), stable, by every output of f. Its row is in
// DESIGN.md "Leaves". jq defines sort_by through _sort_by_impl over map([f]) (src/builtin.jq, src/builtin.c at tag
// jq-1.8.2): f's outputs, all of them, are the key, an array compared by jq's total order; ties keep their input
// order, as the C sort breaks them by index. sort itself sorts by the elements. A non-array fails with jq's message;
// a _by on an object first runs f over the object's values, then fails because the input is no array.

import { evaluate } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { typeError, typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { isObject, typeOf } from '../core/value.js';
import { compare } from '../eval/compare.js';

/** The values `.[]` walks: an array's elements, an object's values; jq's message otherwise. */
function valuesOf(input) {
  if (Array.isArray(input)) return input;
  if (isObject(input)) return Object.keys(input).map((key) => input[key]);
  throw new JqError(`Cannot iterate over ${typeOf(input)} (${dumpTrunc(input)})`);
}

// `compare` (L11) is a total order except that anything holding NaN is not equal to itself: `nan < nan` is true, so
// `compare(a, b)` and `compare(b, a)` can both be negative. jq's sort breaks those ties by input order, like any
// other tie, so the comparator handed to the sort reports no order rather than an inconsistent one.
function keyCompare(a, b) {
  const r = compare(a, b);
  if (r === 0) return 0;
  const reverse = compare(b, a);
  if (reverse === 0) return r;
  if (r < 0 && reverse < 0) return 0;
  if (r > 0 && reverse > 0) return 0;
  return r;
}

/** `values` in jq's order, by `keys[i]` for `values[i]`; ties keep their input order. */
function sortedBy(values, keys) {
  const order = values.map((_, index) => index);
  order.sort((a, b) => keyCompare(keys[a], keys[b]) || a - b);
  return order.map((index) => values[index]);
}

function sort(input) {
  if (!Array.isArray(input)) throw typeError(input, 'cannot be sorted, as it is not an array');
  return sortedBy(input, input);
}

function* sortBy(input, args, _env) {
  const filter = args[0];
  const keys = valuesOf(input).map((value) => [...evaluate(filter.node, value, filter.env)]);
  if (!Array.isArray(input)) throw typeError2(input, keys, 'cannot be sorted, as they are not both arrays');
  yield sortedBy(input, keys);
}

defineBuiltin({ name: 'sort', arity: 0, fn: sort });
defineBuiltin({ name: 'sort_by', arity: 1, gen: sortBy });
