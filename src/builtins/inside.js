// L45-inside (claim group G04-contains): the builtin inside(b). Its row is in DESIGN.md "Leaves". jq-1.8.2
// defines it as contains turned round (src/builtin.jq): the input is inside b where b contains the input.

import { defineBuiltin } from '../core/registry.js';
import { containsValue } from './contains.js';

/** jq's inside: `input | inside(b)` is `b | contains(input)`. */
function inside(input, arg) {
  return containsValue(arg, input);
}

defineBuiltin({ name: 'inside', arity: 1, fn: inside });
