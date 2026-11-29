// G02-entries: map a filter over entries, then rebuild the object.

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { fromEntries, toEntries } from './entries.js';

function* withEntries(input, [filter]) {
  const pairs = [];
  for (const pair of toEntries(input)) {
    for (const result of evaluate(filter.node, pair, filter.env)) pairs.push(result);
  }
  yield fromEntries(pairs);
}

defineBuiltin({ name: 'with_entries', arity: 1, gen: withEntries });
