// L46-indices (claim group G05-indices): the builtin indices(i), code point offsets on strings, positions on
// arrays. Its row is in DESIGN.md "Leaves". jq-1.8.2 defines indices in jq (src/builtin.jq) over jv_get and the
// C _strindices:
//
//   def indices($i): if type == "array" and ($i|type) == "array" then .[$i]
//     elif type == "array" then .[[$i]]
//     elif type == "string" and ($i|type) == "string" then _strindices($i)
//     else .[$i] end;
//
// so on an array it is L06's indexValue by the needle itself (an array needle: jv_array_indexes, each start of
// an equal window, the window whole inside the array) or by the needle wrapped in an array (any other needle:
// the positions of the equal elements); on a string by a string it is jv_string_indexes (src/jv.c), each code
// point offset where the needle occurs, overlaps counted, an empty needle nowhere; on anything else it is the
// plain index of the input by the needle, with jv_get's answer or error. index and rindex are defined through
// this one function (src/builtins/index-rindex.js).

import { defineBuiltin } from '../core/registry.js';
import { indexValue } from '../eval/access.js';

// jv_string_indexes over code points: each offset where `needle` occurs in `haystack`, in order.
function stringIndexes(haystack, needle) {
  const hay = Array.from(haystack);
  const need = Array.from(needle);
  const out = [];
  if (need.length === 0) return out;
  for (let i = 0; i + need.length <= hay.length; i += 1) {
    if (need.every((point, j) => hay[i + j] === point)) out.push(i);
  }
  return out;
}

/** jq's indices(i) on `input`, needle `needle`: an array of positions, or the fallthrough index's answer. */
export function indices(input, needle) {
  if (Array.isArray(input)) return indexValue(input, Array.isArray(needle) ? needle : [needle]);
  if (typeof input === 'string' && typeof needle === 'string') return stringIndexes(input, needle);
  return indexValue(input, needle);
}

defineBuiltin({ name: 'indices', arity: 1, fn: indices });
