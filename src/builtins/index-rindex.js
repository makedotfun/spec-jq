// L47-index-rindex (claim group G05-indices): the builtins index(i) and rindex(i). Its row is in DESIGN.md
// "Leaves". jq-1.8.2 defines them through indices: index(s) is indices(s) | .[0], and rindex(s) is
// indices(s) | .[-1:][0] (the slice form shows in the error an object input gives: "Cannot index number with
// object ({\"start\":-1,\"end\":null})", where .[-1] would say "with number (-1)"). Both go through indexValue
// and sliceValue (L06-access), so every error is jv_get's, letter for letter.

import { indexValue, sliceValue } from '../eval/access.js';
import { defineBuiltin } from '../core/registry.js';
import { indicesValue } from './indices.js';

// jq's index(s): the first position where s occurs, or null where it does not occur.
function index(input, needle) {
  return indexValue(indicesValue(input, needle), 0);
}

// jq's rindex(s): the last position where s occurs, or null where it does not occur.
function rindex(input, needle) {
  return indexValue(sliceValue(indicesValue(input, needle), -1, null), 0);
}

defineBuiltin({ name: 'index', arity: 1, fn: index });
defineBuiltin({ name: 'rindex', arity: 1, fn: rindex });
