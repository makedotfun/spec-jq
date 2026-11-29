// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`, `,`,
// access, slices, iteration, calls, `as` and def (DESIGN.md "Path mode" and "Leaves"). In path mode each output is
// a pair {path, value}: `path` is an array of keys (numbers, strings, and {start, end} objects for slices), or null
// when the output is no path of the input. A node kind with no path evaluator of its own follows core's identity
// rule (src/core/eval.js): each output keeps the input's path when it is identical to the input's value.
//
// The rules, checked against jq 1.8.2:
// - `.`, `|` and `,` thread the pair through; an index, slice or iteration appends its key to the path.
// - A non-path reaching an index, an iteration or the end of path(f) raises jq's Invalid-path-expression errors.
// - An `optional` step drops only its own error (Cannot index / Cannot iterate / the slice error); the
//   Invalid-path-expression errors are not its own and still raise.
// - An index or slice runs its key (or its bounds, the start outermost) in value mode on the pair's value, before
//   the term, as in value mode; a slice appends the raw {start, end} object, null for an open end.
// - A call runs a user def's body in path mode; a builtin with a `paths` entry runs that; a jq-source builtin runs
//   its body in path mode; any other builtin follows the identity rule on its value-mode outputs.
// - `as` runs its source in value mode (so an error of the source is its value-mode error) and its body in path
//   mode on the pair the binder received, so `.a as $x | .b` gives ["b"] and `.a as $x | $x` is no path.
// - getpath(p) in path mode yields the pair whose path is the incoming path followed by p, or no path when the
//   incoming path is none; a non-array p raises "Path must be specified as an array".
// - paths enumerates every path below the root, depth-first; paths(f) yields a path once for each truthy output of
//   f run in value mode on the value at that path, the root included (its path is never yielded).

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, defineBuiltin, definePaths } from '../core/registry.js';
import { identical, isObject, newObject, truthy } from '../core/value.js';
import { indexValue, sliceValue } from './access.js';
import { callDefinition, sourceDefinition } from './call.js';
import { entriesOf } from './iterate.js';

/** `Invalid path expression near attempt to access element <key> of <value>`. */
function invalidAccess(key, value) {
  return new JqError(`Invalid path expression near attempt to access element ${dumpTrunc(key)} of ${dumpTrunc(value)}`);
}

/** `Invalid path expression near attempt to iterate through <value>`. */
function invalidIterate(value) {
  return new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(value)}`);
}

/** `Invalid path expression with result <value>`. */
function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

// --- the path-mode evaluators -------------------------------------------------------------------------------------

function* pipePaths(node, pv, env) {
  for (const out of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, out, env);
}

function* commaPaths(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
}

function* indexPaths(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) {
    for (const out of evaluatePaths(node.target, pv, env)) {
      if (out.path === null) throw invalidAccess(key, out.value);
      let value;
      try {
        value = indexValue(out.value, key);
      } catch (err) {
        if (node.optional && err instanceof JqError) continue;
        throw err;
      }
      yield { path: [...out.path, key], value };
    }
  }
}

/** The {start, end} object a slice appends to a path, the raw bounds (null for an open end). */
function sliceKey(from, to) {
  const slice = newObject();
  slice.start = from;
  slice.end = to;
  return slice;
}

function* slicePaths(node, pv, env) {
  for (const from of node.from === null ? [null] : evaluate(node.from, pv.value, env)) {
    for (const to of node.to === null ? [null] : evaluate(node.to, pv.value, env)) {
      const key = sliceKey(from, to);
      for (const out of evaluatePaths(node.target, pv, env)) {
        if (out.path === null) throw invalidAccess(key, out.value);
        let value;
        try {
          value = sliceValue(out.value, from, to);
        } catch (err) {
          if (node.optional && err instanceof JqError) continue;
          throw err;
        }
        yield { path: [...out.path, key], value };
      }
    }
  }
}

function* iteratePaths(node, pv, env) {
  for (const out of evaluatePaths(node.target, pv, env)) {
    if (out.path === null) throw invalidIterate(out.value);
    let entries;
    try {
      entries = entriesOf(out.value);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    for (const [key, value] of entries) yield { path: [...out.path, key], value };
  }
}

function* callPaths(node, pv, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, pv.value, env, (bound) => evaluatePaths(definition.body, pv, bound));
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new JqCompileError(`${node.name}/${node.args.length} is not defined`);
  const args = node.args.map((arg) => ({ node: arg, env }));
  if (builtin.paths !== undefined) {
    yield* builtin.paths(pv, args, env);
    return;
  }
  if (builtin.body !== undefined) {
    const source = sourceDefinition(builtin);
    yield* callDefinition(source, node.args, pv.value, env, (bound) => evaluatePaths(source.body, pv, bound));
    return;
  }
  for (const value of evaluate(node, pv.value, env)) {
    yield { path: keepsPath(node.name, value, pv.value) ? pv.path : null, value };
  }
}

// Whether a builtin's output `value` keeps the input pair's path: jq's jv_identical is the same value, not merely
// an equal one, so a freshly computed number or string never keeps a path, while null and the booleans (singletons
// in jq) and a container handed back itself do. The one exception is a builtin that yields its input itself: jq
// defines select and the type selectors through select (src/builtin.jq), so their outputs are the input's own
// values and keep its path, numbers and strings included.
const PASS_THROUGH = new Set([
  'select', 'arrays', 'objects', 'iterables', 'booleans', 'numbers', 'strings', 'nulls', 'values', 'scalars',
]);

function keepsPath(name, value, input) {
  if (!identical(value, input)) return false;
  if (value === null || typeof value === 'boolean' || typeof value === 'object') return true;
  return PASS_THROUGH.has(name);
}

function* funcDefPaths(node, pv, env) {
  const definition = { params: node.params, body: node.body, env: null };
  const nextEnv = env.withFunc(node.name, node.params.length, definition);
  definition.env = nextEnv;
  yield* evaluatePaths(node.rest, pv, nextEnv);
}

function* bindPaths(node, pv, env) {
  for (const value of evaluate(node.source, pv.value, env)) {
    yield* bindPatterns(node.patterns, value, env, (bound) => evaluatePaths(node.body, pv, bound));
  }
}

definePaths('Identity', (_node, pv) => [pv]);
definePaths('Pipe', pipePaths);
definePaths('Comma', commaPaths);
definePaths('Index', indexPaths);
definePaths('Slice', slicePaths);
definePaths('Iterate', iteratePaths);
definePaths('Call', callPaths);
definePaths('FuncDef', funcDefPaths);
definePaths('Bind', bindPaths);

// --- the shared exports -------------------------------------------------------------------------------------------

/** jq's getpath of one path array on one value: each key read by indexValue in turn. */
export function getPath(value, path) {
  if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
  let current = value;
  for (const key of path) current = indexValue(current, key);
  return current;
}

/** The path arrays `path(node)` yields on `value` in `env`, raising for a result that is no path. */
export function* pathsOf(node, value, env) {
  for (const out of evaluatePaths(node, { path: [], value }, env)) {
    if (out.path === null) throw invalidResult(out.value);
    yield out.path;
  }
}

// --- the builtins ---------------------------------------------------------------------------------------------------

function* genPath(input, [f]) {
  yield* pathsOf(f.node, input, f.env);
}

function* genGetpath(input, [arg]) {
  for (const path of evaluate(arg.node, input, arg.env)) yield getPath(input, path);
}

function* pathsGetpath(pv, [arg]) {
  for (const path of evaluate(arg.node, pv.value, arg.env)) {
    const value = getPath(pv.value, path);
    yield { path: pv.path === null ? null : [...pv.path, ...path], value };
  }
}

/** Every path below `prefix` in `value`, depth-first, the path of each child before its own children. */
function* childPaths(value, prefix) {
  if (!Array.isArray(value) && !isObject(value)) return;
  for (const [key, child] of entriesOf(value)) {
    const path = [...prefix, key];
    yield path;
    yield* childPaths(child, path);
  }
}

function* genPaths(input) {
  yield* childPaths(input, []);
}

/** Every pair below the root, depth-first, the root first: the pairs paths(f) runs its filter over. */
function* allPairs(value, prefix) {
  yield { path: prefix, value };
  if (Array.isArray(value) || isObject(value)) {
    for (const [key, child] of entriesOf(value)) yield* allPairs(child, [...prefix, key]);
  }
}

function* genPathsFilter(input, [f]) {
  for (const pv of allPairs(input, [])) {
    for (const cond of evaluate(f.node, pv.value, f.env)) {
      if (truthy(cond) && pv.path.length > 0) yield pv.path;
    }
  }
}

defineBuiltin({ name: 'path', arity: 1, gen: genPath });
defineBuiltin({ name: 'getpath', arity: 1, gen: genGetpath, paths: pathsGetpath });
defineBuiltin({ name: 'paths', arity: 0, gen: genPaths });
defineBuiltin({ name: 'paths', arity: 1, gen: genPathsFilter });
