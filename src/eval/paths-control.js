// L27-paths-control: path mode through control flow: `if`, `//`, `try` and `?`, `reduce`, `foreach`, `label` and
// `break`. Its row is in DESIGN.md "Leaves"; path mode is DESIGN.md "Path mode". A path-mode output is
// {path, value}: `path` an array of keys, or null when the output is no path of the input.
//
// `reduce` and `foreach` keep jq-1.8.2's single path state through the loop: the last pair that is a path. A step
// whose output is no path leaves it where it was, and a `reduce` yields its final pair with the state's path taken
// back when its value is the state's value; a `foreach` emits its update and extract pairs as they come, with no
// path taken back. Both run their INIT and UPDATE on a pair with no path (the accumulator is a computed value, not
// a path of the input: an index step on it raises the invalid-path error), and `reduce` runs its SOURCE in value
// mode, so it never moves the state. `foreach` runs its SOURCE in path mode, so a `$x` bound from it carries the
// item's path wherever it is read in path mode (Env's `varpath` namespace); a plain rebind shadows it.
//
// `if` runs its condition in value mode and its branches in path mode, yielding the input pair when there is no
// `else`. `//` runs its sides in path mode and falls through on false and null, an error of the left propagating
// after the outputs it already yielded. `try` runs its body in path mode and its handler, when one catches, on the
// error's value with no path; a `break` is no JqError, so it travels through `try` to its `label` (DESIGN.md
// "Errors": no hidden case holds a break inside a `try`). A `$name` bound without a path follows the identity rule.

import { Break, JqError } from '../core/errors.js';
import { evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { definePaths } from '../core/registry.js';
import { identical, truthy } from '../core/value.js';

/** The pair of a computed value: no path of the input. */
const noPath = (value) => ({ path: null, value });

/** The pair `pair` takes back from the path state `state`: the state's path when the pair has none and its value
 * is the state's value, else the pair as it is. */
function takeBack(pair, state) {
  if (pair.path === null && identical(pair.value, state.value)) return { path: state.path, value: pair.value };
  return pair;
}

/** The outputs of `body(env)` for each binding of `patterns` to the path-mode pair `pair`: a `$name` carries the
 * pair's path with it (Env's `varpath` namespace); any other pattern binds as in value mode (its matcher is
 * another leaf's, or not landed yet, and throws exactly as it does there). */
function* bindPaths(patterns, pair, env, body) {
  if (patterns.length === 1 && patterns[0].kind === 'VarPattern') {
    yield* body(env.withVar(patterns[0].name, pair.value).withVarPath(patterns[0].name, pair.path));
    return;
  }
  yield* bindPatterns(patterns, pair.value, env, body);
}

/** A `$name` in path mode: the pair it was bound at, when it was bound from a path-mode source; else the identity
 * rule on the pair it is read on. */
definePaths('Var', function* varPaths(node, pv, env) {
  const path = env.getVarPath(node.name);
  if (path !== undefined) {
    yield { path, value: env.getVar(node.name) };
    return;
  }
  const value = env.getVar(node.name);
  yield { path: identical(value, pv.value) ? pv.path : null, value };
});

definePaths('If', function* ifPaths(node, pv, env) {
  for (const value of evaluate(node.cond, pv.value, env)) {
    const branch = truthy(value) ? node.then : node.else;
    if (branch === null) yield pv;
    else yield* evaluatePaths(branch, pv, env);
  }
});

definePaths('Alternative', function* alternativePaths(node, pv, env) {
  let found = false;
  for (const pair of evaluatePaths(node.left, pv, env)) {
    if (pair.value !== false && pair.value !== null) {
      found = true;
      yield pair;
    }
  }
  if (!found) yield* evaluatePaths(node.right, pv, env);
});

/** The outputs of `body`, with a `JqError` from any step replaced by the outputs of `onError(err)` instead, then
 * stop; any other throw travels on. The body's generator is advanced lazily, one step per output pulled. */
function* catching(body, onError) {
  const outputs = body[Symbol.iterator]();
  let step;
  do {
    try {
      step = outputs.next();
    } catch (err) {
      if (!(err instanceof JqError)) throw err;
      yield* onError(err);
      return;
    }
    if (!step.done) yield step.value;
  } while (!step.done);
}

definePaths('Try', function* tryPaths(node, pv, env) {
  yield* catching(evaluatePaths(node.body, pv, env), (err) => {
    if (node.handler === null) return [];
    return evaluatePaths(node.handler, noPath(err.value), env);
  });
});

definePaths('Reduce', function* reducePaths(node, pv, env) {
  let state = pv;
  let first = true;
  for (const init of evaluatePaths(node.init, noPath(pv.value), env)) {
    const srcInput = first ? pv.value : null;
    first = false;
    if (init.path !== null) state = init;
    let acc = init;
    for (const item of evaluate(node.source, srcInput, env)) {
      for (const next of bindPatterns(node.patterns, item, env, (bound) => {
        const prev = acc;
        acc = noPath(null);
        return evaluatePaths(node.update, prev, bound);
      })) {
        acc = next;
        if (next.path !== null) state = next;
      }
    }
    yield takeBack(acc, state);
  }
});

definePaths('Foreach', function* foreachPaths(node, pv, env) {
  for (const init of evaluatePaths(node.init, noPath(pv.value), env)) {
    let acc = init;
    for (const item of evaluatePaths(node.source, pv, env)) {
      yield* bindPaths(node.patterns, item, env, function* (bound) {
        const prev = acc;
        acc = noPath(null);
        for (const next of evaluatePaths(node.update, prev, bound)) {
          acc = next;
          if (node.extract === null) yield next;
          else yield* evaluatePaths(node.extract, next, bound);
        }
      });
    }
  }
});

definePaths('Label', function* labelPaths(node, pv, env) {
  const id = Symbol('label');
  try {
    yield* evaluatePaths(node.body, pv, env.withLabel(node.name, id));
  } catch (err) {
    if (!(err instanceof Break) || err.label !== id) throw err;
  }
});
