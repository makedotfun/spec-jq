// L46-indices (claim group G05-indices): the builtin indices(i), code point offsets on strings, positions on
// arrays. Its row is in DESIGN.md "Leaves". jq 1.8.2's builtin.jq definition, with _strindices (src/jv.c
// jv_string_indexes) done here in code points: an array input searches for the argument as a subsequence, a
// string input for the argument as a substring, and anything else is indexed by the argument, all through
// L06-access's indexValue. An empty needle matches nowhere, and a match may overlap the last: jq's scan advances
// one byte past the match start, one code point here.

import { defineBuiltin } from '../core/registry.js';
import { indexValue } from '../eval/access.js';

// jq's jv_string_indexes: every code point offset where `needle` starts in `haystack`, overlapping matches
// included, an empty needle matching nowhere.
function stringIndices(haystack, needle) {
  const hay = Array.from(haystack);
  const ndl = Array.from(needle);
  const out = [];
  if (ndl.length === 0) return out;
  for (let i = 0; i + ndl.length <= hay.length; i++) {
    let match = true;
    for (let j = 0; j < ndl.length; j++) {
      if (hay[i + j] !== ndl[j]) {
        match = false;
        break;
      }
    }
    if (match) out.push(i);
  }
  return out;
}

/** jq's `indices($i)`: an array input by the argument as a subsequence, a string input by the argument as a substring, anything else indexed by the argument. */
function indices(input, arg) {
  if (Array.isArray(input) && Array.isArray(arg)) return indexValue(input, arg);
  if (Array.isArray(input)) return indexValue(input, [arg]);
  if (typeof input === 'string' && typeof arg === 'string') return stringIndices(input, arg);
  return indexValue(input, arg);
}

defineBuiltin({ name: 'indices', arity: 1, fn: indices });
