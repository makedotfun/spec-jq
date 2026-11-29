// L61-bsearch: the builtin bsearch(x), the insertion point written as -1 - i. Its row is in
// DESIGN.md "Leaves" and its answers in "Wave 3: what jq-1.8.2 answers". The search is jq-1.8.2's
// binary search: low 0, high the length, exclusive, the midpoint floor((low + high) / 2), and the
// first equal element found is returned at once. A non-array input raises
// `<type> (<value>) cannot be searched from`, as jq-1.8.2 does.

import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { compare } from '../eval/compare.js';

/** The index of `x` in `input`, or -1 - i where i is where it would be inserted. */
function bsearch(input, x) {
  if (!Array.isArray(input)) throw typeError(input, 'cannot be searched from');
  let low = 0;
  let high = input.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const cmp = compare(input[mid], x);
    if (cmp === 0) return mid;
    if (cmp < 0) low = mid + 1;
    else high = mid;
  }
  return -1 - low;
}

defineBuiltin({ name: 'bsearch', arity: 1, fn: bsearch });
