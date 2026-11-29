// L33-add-any-all: `add`, `any` and `all` (jq 1.8.2, src/builtin.jq).
//
//   def add(f): reduce f as $x (null; . + $x);
//   def add: add(.[]);
//   def any(generator; condition): isempty(generator|condition or empty)|not;
//   def all(generator; condition): isempty(generator|condition and empty);
//   def any(condition): any(.[]; condition);
//   def all(condition): all(.[]; condition);
//   def any: any(.[]; .);
//   def all: all(.[]; .);
//
// jq's `or`/`and` consume the condition's outputs one at a time until one decides:
// `any` is true when some element's condition yields a truthy output, `all` is false when
// some element's condition yields a falsy one. An error met on the way there propagates,
// and both stop as soon as the answer is known, so a later error is never reached.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { isObject, truthy } from '../core/value.js';
import { add } from '../eval/additive.js';

/** The elements `.[]` yields for `input`: an array's items, an object's values. */
function itemsOf(input) {
  if (Array.isArray(input)) return input;
  if (isObject(input)) return Object.values(input);
  throw new JqError(`Cannot iterate over ${describe(input)}`);
}

/** `add`: the fold of `.[]`'s outputs under `+`, starting from null. */
function addAll(input) {
  let acc = null;
  for (const item of itemsOf(input)) acc = add(acc, item);
  return acc;
}

/** `add(f)`: the fold of `f`'s outputs under `+`, starting from null. */
function* addMapped(input, [f]) {
  let acc = null;
  for (const item of evaluate(f.node, input, f.env)) acc = add(acc, item);
  yield acc;
}

/**
 * `any(generator; condition)`: true as soon as some generator output's condition yields a
 * truthy output; false once the generator and every condition run out without one.
 */
function* anyOf(input, [g, c]) {
  for (const item of evaluate(g.node, input, g.env)) {
    for (const outcome of evaluate(c.node, item, c.env)) {
      if (truthy(outcome)) {
        yield true;
        return;
      }
    }
  }
  yield false;
}

/** `any(condition)`: `any(.[]; condition)`. */
function* anyEach(input, [c]) {
  for (const item of itemsOf(input)) {
    for (const outcome of evaluate(c.node, item, c.env)) {
      if (truthy(outcome)) {
        yield true;
        return;
      }
    }
  }
  yield false;
}

/** `any`: `any(.[]; .)`. */
function anyPlain(input) {
  for (const item of itemsOf(input)) if (truthy(item)) return true;
  return false;
}

/**
 * `all(generator; condition)`: false as soon as some generator output's condition yields a
 * falsy output; true once the generator and every condition run out without one.
 */
function* allOf(input, [g, c]) {
  for (const item of evaluate(g.node, input, g.env)) {
    for (const outcome of evaluate(c.node, item, c.env)) {
      if (!truthy(outcome)) {
        yield false;
        return;
      }
    }
  }
  yield true;
}

/** `all(condition)`: `all(.[]; condition)`. */
function* allEach(input, [c]) {
  for (const item of itemsOf(input)) {
    for (const outcome of evaluate(c.node, item, c.env)) {
      if (!truthy(outcome)) {
        yield false;
        return;
      }
    }
  }
  yield true;
}

/** `all`: `all(.[]; .)`. */
function allPlain(input) {
  for (const item of itemsOf(input)) if (!truthy(item)) return false;
  return true;
}

defineBuiltin({ name: 'add', arity: 0, fn: addAll });
defineBuiltin({ name: 'add', arity: 1, gen: addMapped });
defineBuiltin({ name: 'any', arity: 0, fn: anyPlain });
defineBuiltin({ name: 'any', arity: 1, gen: anyEach });
defineBuiltin({ name: 'any', arity: 2, gen: anyOf });
defineBuiltin({ name: 'all', arity: 0, fn: allPlain });
defineBuiltin({ name: 'all', arity: 1, gen: allEach });
defineBuiltin({ name: 'all', arity: 2, gen: allOf });
