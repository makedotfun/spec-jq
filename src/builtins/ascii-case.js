// L53-ascii-case (claim group G06-codepoints): the builtins ascii_downcase and ascii_upcase. Its row is in
// DESIGN.md "Leaves". jq defines both through explode and implode (src/builtin.jq at tag jq-1.8.2):
// ascii_downcase is explode, add 32 to every code point from A (65) to Z (90), implode; ascii_upcase is
// explode, take 32 from every code point from a (97) to z (122), implode. This leaf carries out those
// definitions over L52's two functions, so a non-string input raises explode's own error, exactly as in jq,
// and nothing outside the ASCII letters ever moves: a non-ASCII letter keeps its case.

import { defineBuiltin } from '../core/registry.js';
import { explodeString, implodeArray } from './explode-implode.js';

/** The input with every code point from `first` to `last` shifted by `delta`, jq's case-map shape. */
function shiftCase(input, first, last, delta) {
  const points = explodeString(input).map((point) => (point >= first && point <= last ? point + delta : point));
  return implodeArray(points);
}

defineBuiltin({ name: 'ascii_downcase', arity: 0, fn: (input) => shiftCase(input, 65, 90, 32) });
defineBuiltin({ name: 'ascii_upcase', arity: 0, fn: (input) => shiftCase(input, 97, 122, -32) });
