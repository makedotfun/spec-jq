// L34-range: the builtins range(n), range(a; b) and range(a; b; step) (DESIGN.md "Leaves"). A `gen` builtin: the
// call leaf hands each argument as a closure {node, env}, and every argument is evaluated on the call's input in the
// caller's env, so a filter argument's several outputs give several ranges: the last argument's outputs vary
// outermost, as the call leaf's own tuples do.
//
// range(n) is range(0; n) and range(a; b) is range(a; b; 1). The two-bound forms demand a number for each bound, a
// string or null or an array raising "Range bounds must be numeric". The three-bound form demands no such thing: it
// starts at `a` and adds `step` until the value reaches `b`, comparing by jq's total order, so a step that does not
// move toward the bound ends the generator at once, a zero step included (range(0; 10; 0) is empty, never endless),
// and a bound or step of the wrong type raises what `+` raises for the pair. Values are accumulated with jq's own
// `+` and never re-derived from an index, so range(0; 1; 0.1) gives 0.30000000000000004 in the fourth place exactly as
// jq-1.8.2 does (checked against the binary).
//
// Error messages are jq's, letter for letter: "Range bounds must be numeric" for the two-bound forms, and for the
// three-bound form whatever `+` says for the pair ("number (0) and string (\"a\") cannot be added").

import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { evaluate } from '../core/eval.js';
import { add } from '../eval/additive.js';
import { compare } from '../eval/compare.js';

const BOUNDS = 'Range bounds must be numeric';

// Every tuple of the arguments' outputs, the last argument's varying outermost, as the call leaf's tuples do; each
// tuple is the argument list `rangeOf` then reads.
function* tuples(args, input, i, sofar) {
  if (i === args.length) {
    yield sofar;
    return;
  }
  for (const value of evaluate(args[i].node, input, args[i].env)) {
    yield* tuples(args, input, i + 1, [...sofar, value]);
  }
}

// from, from+step, ... while the running value is still short of `to`: below it for a step above 0, above it for a
// step below 0, both by jq's total order, which puts a string above a number and null below it. A step equal to 0
// yields nothing, so range(0; 10; 0) is empty and never endless; a step of null is below 0 by that order and, from 0
// toward 10, yields nothing either. A step of the wrong type is not refused here: the series yields its first value
// and then `+` raises for the pair, exactly as jq-1.8.2 prints 0 before failing on range(0; 2; "a"). Values come from
// the one before them through jq's `+`, never from an index, so range(0; 1; 0.1) carries 0.30000000000000004 where
// jq-1.8.2 does.
function* series(from, to, step) {
  const direction = compare(step, 0);
  if (direction === 0) return;
  let value = from;
  while (direction > 0 ? compare(value, to) < 0 : compare(value, to) > 0) {
    yield value;
    value = add(value, step);
  }
}

function* rangeOf(bounds, arity) {
  if (arity === 3) {
    yield* series(bounds[0], bounds[1], bounds[2]);
    return;
  }
  const from = arity === 1 ? 0 : bounds[0];
  const to = arity === 1 ? bounds[0] : bounds[1];
  if (typeof from !== 'number' || typeof to !== 'number') throw new JqError(BOUNDS);
  yield* series(from, to, 1);
}

function* range(input, args) {
  for (const bounds of tuples(args, input, 0, [])) yield* rangeOf(bounds, args.length);
}

defineBuiltin({ name: 'range', arity: 1, gen: range });
defineBuiltin({ name: 'range', arity: 2, gen: range });
defineBuiltin({ name: 'range', arity: 3, gen: range });
