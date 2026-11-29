// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`, `,`,
// access, slices, iteration, calls, `as` and def. Its row is in DESIGN.md "Leaves"; path mode is DESIGN.md "Path
// mode": a pair is {path, value}, path an array of keys or null for a value that is no path of the input, and a kind
// with no registered evaluator follows the identity rule (core/eval.js). jq's rules: an access or an iteration whose
// term is no path raises `Invalid path expression near attempt to access element K of V` / `... to iterate through V`
// before its own error, and its own error otherwise (dropped by a `?`); the inputs of a path expression run in value
// mode; an iteration, a call and `as` keep the path of their term, and `path(f)` raises jq's `Invalid path
// expression with result V` for a result that is no path.

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, defineBuiltin, definePaths } from '../core/registry.js';
import { identical, isObject, newObject, truthy } from '../core/value.js';
import { indexValue } from './access.js';
import { callDefinition, sourceDefinition } from './call.js';
import { entriesOf } from './iterate.js';

function invalidElement(key, value) {
  return new JqError(`Invalid path expression near attempt to access element ${dumpTrunc(key)} of ${dumpTrunc(value)}`);
}

function invalidIterate(value) {
  return new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(value)}`);
}

function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

function pair(path, value) {
  return { path, value };
}

// The key jq's gen_slice_index builds for `.[from:to]` (access's sliceKey, which is private there).
function sliceKey(from, to) {
  const slice = newObject();
  slice.start = from;
  slice.end = to;
  return slice;
}

// The outputs of an access's term: each must be a path, or the invalid-path error names the key; the access's own
// error is raised otherwise, and dropped by a `?`.
function* accessStep(node, pv, key, env) {
  for (const target of evaluatePaths(node.target, pv, env)) {
    if (target.path === null) throw invalidElement(key, target.value);
    let value;
    try {
      value = indexValue(target.value, key);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    yield pair([...target.path, key], value);
  }
}

definePaths('Identity', function* identity(_node, pv) {
  yield pv;
});

definePaths('Pipe', function* pipe(node, pv, env) {
  for (const left of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, left, env);
});

definePaths('Comma', function* comma(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
});

definePaths('Index', function* index(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) yield* accessStep(node, pv, key, env);
});

definePaths('Slice', function* slice(node, pv, env) {
  const froms = node.from === null ? [null] : evaluate(node.from, pv.value, env);
  for (const from of froms) {
    const tos = node.to === null ? [null] : evaluate(node.to, pv.value, env);
    for (const to of tos) yield* accessStep(node, pv, sliceKey(from, to), env);
  }
});

definePaths('Iterate', function* iterate(node, pv, env) {
  for (const target of evaluatePaths(node.target, pv, env)) {
    if (target.path === null) throw invalidIterate(target.value);
    let entries;
    try {
      entries = entriesOf(target.value);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    for (const [key, value] of entries) yield pair([...target.path, key], value);
  }
});

// A call keeps the path its definition's body keeps (a user def, or a jq-source builtin's body); a builtin with a
// `paths(pv, args, env)` generator runs it; any other builtin follows the identity rule.
definePaths('Call', function* call(node, pv, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, pv.value, env, (scope) => evaluatePaths(definition.body, pv, scope));
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new Error(`spec-jq: no builtin ${node.name}/${node.args.length}`);
  if (builtin.paths !== undefined) {
    yield* builtin.paths(pv, node.args.map((arg) => ({ node: arg, env })), env);
    return;
  }
  if (builtin.gen === undefined && builtin.fn === undefined) {
    const source = sourceDefinition(builtin);
    yield* callDefinition(source, node.args, pv.value, env, (scope) => evaluatePaths(source.body, pv, scope));
    return;
  }
  for (const value of evaluate(node, pv.value, env)) {
    yield pair(identical(value, pv.value) ? pv.path : null, value);
  }
});

definePaths('FuncDef', function* funcDef(node, pv, env) {
  const definition = { params: node.params, body: node.body, env: null };
  const scope = env.withFunc(node.name, node.params.length, definition);
  definition.env = scope;
  yield* evaluatePaths(node.rest, pv, scope);
});

// `source as patterns | body`: the source runs in value mode, and the body keeps the path of the `as` node.
definePaths('Bind', function* bind(node, pv, env) {
  for (const value of evaluate(node.source, pv.value, env)) {
    yield* bindPatterns(node.patterns, value, env, (scope) => evaluatePaths(node.body, pv, scope));
  }
});

// --- the builtins ---------------------------------------------------------------------------------------------------

/** jq's getpath: `value` walked by the keys of `path`, or jq's error when it is no array. */
export function getPath(value, path) {
  if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
  let out = value;
  for (const key of path) out = indexValue(out, key);
  return out;
}

// pathsOf(node, value, env): the path arrays `path(node)` yields on `value` in `env`, with jq's "Invalid path
// expression with result ..." error for a result that is no path.
export function pathsOf(node, value, env) {
  const out = [];
  for (const pv of evaluatePaths(node, pair([], value), env)) {
    if (pv.path === null) throw invalidResult(pv.value);
    out.push(pv.path);
  }
  return out;
}

function* pathBuiltin(input, args) {
  for (const pv of evaluatePaths(args[0].node, pair([], input), args[0].env)) {
    if (pv.path === null) throw invalidResult(pv.value);
    yield pv.path;
  }
}

function* getpathBuiltin(input, args) {
  for (const path of evaluate(args[0].node, input, args[0].env)) yield getPath(input, path);
}

function* getpathPaths(pv, args, _env) {
  for (const path of evaluate(args[0].node, pv.value, args[0].env)) {
    const value = getPath(pv.value, path);
    if (pv.path === null) throw invalidResult(value);
    yield pair([...pv.path, ...path], value);
  }
}

// Every path of a value's descendants, depth first in jq's iteration order (`paths`, walked by recurse(.[]?)).
function* walkPaths(value, prefix) {
  if (!Array.isArray(value) && !isObject(value)) return;
  for (const [key, child] of entriesOf(value)) {
    const at = [...prefix, key];
    yield at;
    yield* walkPaths(child, at);
  }
}

function* pathsBuiltin(input) {
  yield* walkPaths(input, []);
}

function* pathsFiltered(input, args) {
  const arg = args[0];
  for (const at of walkPaths(input, [])) {
    const value = getPath(input, at);
    for (const verdict of evaluate(arg.node, value, arg.env)) {
      if (truthy(verdict)) yield at;
    }
  }
}

defineBuiltin({ name: 'path', arity: 1, gen: pathBuiltin });
defineBuiltin({ name: 'getpath', arity: 1, gen: getpathBuiltin, paths: getpathPaths });
defineBuiltin({ name: 'paths', arity: 0, gen: pathsBuiltin });
defineBuiltin({ name: 'paths', arity: 1, gen: pathsFiltered });
