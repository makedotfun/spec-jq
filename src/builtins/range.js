// L34-range: the builtins range(n), range(a; b) and range(a; b; step). Its row is in DESIGN.md "Leaves".
//
// jq checks only the two bounds: a bound that is not a number raises "Range bounds must be numeric", and it
// does so per argument tuple, after all three arguments have been evaluated (an error in the step argument
// therefore surfaces before the bounds check). The step is never checked: the sequence's direction is the
// step's place in jq's total order against 0 (a string, array or object step counts as positive, null and
// the booleans as negative, NaN as negative because NaN orders below every number, and 0 itself as no
// direction, which yields nothing). Values are produced lazily, each the jq `+` of the previous one and the
// step, so a non-numeric step raises jq's "cannot be added" only after the values before it, a null step
// repeats the bound forever, and fractional steps accumulate exactly as jq's repeated addition does.

import { evaluate } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { add } from '../eval/additive.js';
import { compare } from '../eval/compare.js';

const BOUNDS = 'Range bounds must be numeric';
const ZERO = { constant: 0 };
const ONE = { constant: 1 };

/** One checked range: from, then from + step, ... while still strictly on from's side of to. */
function* sequence(from, to, step) {
  const direction = compare(step, 0);
  if (direction === 0) return;
  let current = from;
  while (direction > 0 ? compare(current, to) < 0 : compare(current, to) > 0) {
    yield current;
    current = add(current, step);
  }
}

/** Every tuple of the sources' outputs, the first source varying slowest; a source is an argument closure or a constant. */
function* tuples(sources, input, index, acc) {
  if (index === sources.length) {
    yield [...acc];
    return;
  }
  const source = sources[index];
  const values = source.node === undefined ? [source.constant] : evaluate(source.node, input, source.env);
  for (const value of values) {
    acc.push(value);
    yield* tuples(sources, input, index + 1, acc);
    acc.pop();
  }
}

function* range(input, sources) {
  for (const [from, to, step] of tuples(sources, input, 0, [])) {
    if (typeof from !== 'number' || typeof to !== 'number') throw new JqError(BOUNDS);
    yield* sequence(from, to, step);
  }
}

defineBuiltin({ name: 'range', arity: 1, gen: (input, args) => range(input, [ZERO, args[0], ONE]) });
defineBuiltin({ name: 'range', arity: 2, gen: (input, args) => range(input, [args[0], args[1], ONE]) });
defineBuiltin({ name: 'range', arity: 3, gen: (input, args) => range(input, [args[0], args[1], args[2]]) });
