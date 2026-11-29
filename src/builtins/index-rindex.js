// L47-index-rindex (claim group G05-indices): the builtins index(i) and rindex(i). Its row is in DESIGN.md
// "Leaves". jq-1.8.2 defines them in jq (src/builtin.jq) through indices:
//
//   def index($i):  indices($i) | .[0];
//   def rindex($i): indices($i) | .[-1:][0];
//
// Each step after indices is L06's indexValue / sliceValue, so an indices that fell through to a plain index
// (an object lookup's value, null) is indexed on exactly as jq indexes it: an array of positions gives its
// first (or last) element or null, null gives null, and a number, string or object raises jv_get's error.

import { defineBuiltin } from '../core/registry.js';
import { indexValue, sliceValue } from '../eval/access.js';
import { indices } from './indices.js';

/** jq's index(i) on `input`, needle `needle`: the first of indices, indexed on as jq indexes it. */
export function index(input, needle) {
  return indexValue(indices(input, needle), 0);
}

/** jq's rindex(i) on `input`, needle `needle`: the last of indices, indexed on as jq indexes it. */
export function rindex(input, needle) {
  return indexValue(sliceValue(indices(input, needle), -1, null), 0);
}

defineBuiltin({ name: 'index', arity: 1, fn: index });
defineBuiltin({ name: 'rindex', arity: 1, fn: rindex });
