// L46-indices (claim group G05-indices): the builtin indices(i), code point offsets on strings, positions on
// arrays. Its row is in DESIGN.md "Leaves". jq-1.8.2's indices is jv_get where it is not a search: on an object it
// answers the value at the key, on null it answers null for a string, number or object key, and on anything else it
// raises jv_get's "Cannot index" error, so those cases go through indexValue (L06-access) unchanged.

import { indexValue } from '../eval/access.js';
import { equals } from '../eval/compare.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';

// The code point offsets where `needle` occurs in `text`, overlapping, or [] when the needle is empty.
function stringIndices(text, needle) {
  const haystack = Array.from(text);
  const pattern = Array.from(needle);
  const found = [];
  if (pattern.length === 0) return found;
  for (let i = 0; i + pattern.length <= haystack.length; i += 1) {
    let at = true;
    for (let j = 0; j < pattern.length; j += 1) {
      if (haystack[i + j] !== pattern[j]) {
        at = false;
        break;
      }
    }
    if (at) found.push(i);
  }
  return found;
}

// The positions where `needle` occurs in `input` as a run of elements, overlapping, or [] when it is empty.
function subArrayIndices(input, needle) {
  const found = [];
  if (needle.length === 0) return found;
  for (let i = 0; i + needle.length <= input.length; i += 1) {
    let at = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (!equals(input[i + j], needle[j])) {
        at = false;
        break;
      }
    }
    if (at) found.push(i);
  }
  return found;
}

// The positions of the elements equal to `needle` under jq's `==` (key order aside, -0 equal to 0).
function elementIndices(input, needle) {
  const found = [];
  for (let i = 0; i < input.length; i += 1) {
    if (equals(input[i], needle)) found.push(i);
  }
  return found;
}

/** jq's indices(i): the positions where i occurs in the input, or jv_get's answer where it is not a search. */
export function indicesValue(input, needle) {
  if (typeOf(input) === 'string') {
    if (typeOf(needle) !== 'string') return indexValue(input, needle);
    return stringIndices(input, needle);
  }
  if (Array.isArray(input)) {
    return Array.isArray(needle) ? subArrayIndices(input, needle) : elementIndices(input, needle);
  }
  return indexValue(input, needle);
}

defineBuiltin({ name: 'indices', arity: 1, fn: indicesValue });
