// L32-recurse: recursive descent: `..`, recurse, recurse(f) and recurse(f; condition), in path mode too. Its row
// is in DESIGN.md "Leaves". These are jq-1.8.2's definitions (src/builtin.jq), with `..` the shorthand for
// recurse:
//
//   def recurse(f): def r: ., (f | r); r;
//   def recurse: recurse(.[]?);
//   def recurse(f; condition): def r: ., (f | select(condition) | r); r;
//
// The input comes first, then the descent into each output of f in turn, depth first and lazily: a consumer that
// stops early (first, limit) never runs the rest of the walk. recurse(f; condition) descends into an output of f
// once for each truthy output of condition on it, as select(condition) passes it through that many times.
//
// Both are path expressions: in path mode the walk runs over {path, value} pairs, f runs in path mode (condition
// still runs in value mode, as select's does), and recurse's `.[]?` step is path mode's optional iteration, which
// checks the path before it iterates.

import { evaluate, evaluatePaths } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { defineBuiltin, defineSyntax } from '../core/registry.js';
import { isObject, truthy } from '../core/value.js';
import { entriesOf } from '../eval/iterate.js';

/** The walk itself: the item, then the walk of each of step(item)'s items in turn. */
function* descend(item, step) {
  yield item;
  for (const child of step(item)) yield* descend(child, step);
}

/** The children `.[]?` gives in value mode: the elements of an array or an object, nothing of anything else. */
function* children(value) {
  if (!Array.isArray(value) && !isObject(value)) return;
  for (const [, child] of entriesOf(value)) yield child;
}

/** The children `.[]?` gives in path mode: the same elements, each under its key. A value that is no path of the
 * input raises path mode's iteration error, as the Iterate step itself does. */
function* childrenPaths(pv) {
  if (pv.path === null) {
    throw new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(pv.value)}`);
  }
  if (!Array.isArray(pv.value) && !isObject(pv.value)) return;
  for (const [key, value] of entriesOf(pv.value)) yield { path: [...pv.path, key], value };
}

/** The outputs of f that condition passes in value mode: each one once per truthy output of condition on it. */
function* passed(f, condition, value) {
  for (const child of evaluate(f.node, value, f.env)) {
    for (const test of evaluate(condition.node, child, condition.env)) {
      if (truthy(test)) yield child;
    }
  }
}

/** The same filter in path mode: f's pairs, kept once per truthy output of condition on the pair's value. */
function* passedPaths(f, condition, pv) {
  for (const child of evaluatePaths(f.node, pv, f.env)) {
    for (const test of evaluate(condition.node, child.value, condition.env)) {
      if (truthy(test)) yield child;
    }
  }
}

defineSyntax('prefix', '..', () => ({ kind: 'Call', name: 'recurse', args: [] }));

defineBuiltin({
  name: 'recurse',
  arity: 0,
  gen: (input) => descend(input, children),
  paths: (pv) => descend(pv, childrenPaths),
});

defineBuiltin({
  name: 'recurse',
  arity: 1,
  gen: (input, [f]) => descend(input, (value) => evaluate(f.node, value, f.env)),
  paths: (pv, [f]) => descend(pv, (item) => evaluatePaths(f.node, item, f.env)),
});

defineBuiltin({
  name: 'recurse',
  arity: 2,
  gen: (input, [f, condition]) => descend(input, (value) => passed(f, condition, value)),
  paths: (pv, [f, condition]) => descend(pv, (item) => passedPaths(f, condition, item)),
});
