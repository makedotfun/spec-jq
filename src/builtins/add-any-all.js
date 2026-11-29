// L33-add-any-all: the builtins add, add(f), any, any(c), any(g; c), all, all(c) and all(g; c). Its row is in
// DESIGN.md "Leaves". jq-1.8.2 defines them in src/builtin.jq: add is a reduce of `+` over `.[]`, and any and
// all are isempty over the generator's outputs with the condition `or`ed / `and`ed with empty — so they stop at
// the first deciding output and never touch what comes after it.

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { truthy } from '../core/value.js';
import { add } from '../eval/additive.js';
import { entriesOf } from '../eval/iterate.js';

/** The values of the input, as `.[]` yields them (an object yields its values). */
function* inputValues(input) {
  for (const [, value] of entriesOf(input)) yield value;
}

/** jq's add: the sum of the input's values with `+`, from null. */
function addValues(input) {
  let acc = null;
  for (const value of inputValues(input)) acc = add(acc, value);
  return acc;
}

/** jq's add(f): the sum of f's outputs with `+`, from null. */
function* evalAddF(input, [f]) {
  let acc = null;
  for (const value of evaluate(f.node, input, f.env)) acc = add(acc, value);
  yield acc;
}

// The shared scan of any and all: `values` yields the candidates, `cond(value)` the condition's outputs for one
// candidate. For any (`want` true) the first truthy condition output decides true; for all (`want` false) the
// first falsy one decides false. A condition that yields nothing decides nothing; an error of either side
// propagates; the scan stops the moment it decides, so a generator's later outputs never run.
function* scan(values, cond, want) {
  for (const value of values) {
    for (const out of cond(value)) {
      if (truthy(out) === want) {
        yield want;
        return;
      }
    }
  }
  yield !want;
}

const identity = (value) => [value];

function* evalAny0(input) {
  yield* scan(inputValues(input), identity, true);
}

function* evalAny1(input, [f]) {
  yield* scan(inputValues(input), (value) => evaluate(f.node, value, f.env), true);
}

function* evalAny2(input, [g, c]) {
  yield* scan(evaluate(g.node, input, g.env), (value) => evaluate(c.node, value, c.env), true);
}

function* evalAll0(input) {
  yield* scan(inputValues(input), identity, false);
}

function* evalAll1(input, [f]) {
  yield* scan(inputValues(input), (value) => evaluate(f.node, value, f.env), false);
}

function* evalAll2(input, [g, c]) {
  yield* scan(evaluate(g.node, input, g.env), (value) => evaluate(c.node, value, c.env), false);
}

defineBuiltin({ name: 'add', arity: 0, fn: addValues });
defineBuiltin({ name: 'add', arity: 1, gen: evalAddF });
defineBuiltin({ name: 'any', arity: 0, gen: evalAny0 });
defineBuiltin({ name: 'any', arity: 1, gen: evalAny1 });
defineBuiltin({ name: 'any', arity: 2, gen: evalAny2 });
defineBuiltin({ name: 'all', arity: 0, gen: evalAll0 });
defineBuiltin({ name: 'all', arity: 1, gen: evalAll1 });
defineBuiltin({ name: 'all', arity: 2, gen: evalAll2 });
