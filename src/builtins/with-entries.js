// L39-with-entries (claim group G02-entries): the builtin with_entries(f). Its row is in DESIGN.md "Leaves".
// jq-1.8.2 defines it through the other two (src/builtin.jq): to_entries | map(f) | from_entries, so an entry
// f drops is gone, one f multiplies is kept twice over, and an error of f's propagates.

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { fromEntries, toEntries } from './entries.js';

function* evalWithEntries(input, [f]) {
  const out = [];
  for (const entry of toEntries(input)) {
    for (const mapped of evaluate(f.node, entry, f.env)) out.push(mapped);
  }
  yield fromEntries(out);
}

defineBuiltin({ name: 'with_entries', arity: 1, gen: evalWithEntries });
