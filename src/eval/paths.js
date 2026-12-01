// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`, `,`,
// access, slices, iteration, calls, `as` and def. Its row is in DESIGN.md "Leaves"; path mode is DESIGN.md "Path
// mode".
//
// In path mode each output is a pair {path, value}: `path` is an array of keys (numbers, strings, and {start, end}
// objects for slices), or null when the output is no path of the input. A step that stays on the input's path
// extends it; anything else becomes a non-path, and a non-path that reaches an index, an iteration or the end of
// path(f) raises jq's message for it. An optional step drops only its own error: the invalid-path errors still
// raise.
//
// path(f) yields the paths of f's outputs. getpath(p) is the value at one path array, and in path mode it appends
// the array to the input's path. paths yields every path but the input's own, in recurse order; paths(f) runs f on
// every value recurse yields, the input included, and yields a path once for each truthy output, the input's own
// never.
//
// Two places where this design parts from jq-1.8.2 (DESIGN.md "Out of scope"): a value identical to the input's
// keeps the input's path even when jq would not (its jv_identical compares numbers by pointer, so `1 | path(1)`
// raises there and gives [] here), and a destructuring pattern never moves the path: only reduce and foreach keep
// a path state of their own, so `path(. as [$a] | $a)` raises here where jq gives [0].

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, defineBuiltin, definePaths } from '../core/registry.js';
import { identical, isObject, newObject, truthy } from '../core/value.js';
import { indexValue, sliceValue } from './access.js';
import { callDefinition, sourceDefinition } from './call.js';
import { entriesOf } from './iterate.js';

// jq's jv_getpath refuses a path longer than this (src/jv_aux.c at tag jq-1.8.2).
const MAX_PATH_DEPTH = 10000;
// The one bound of an open slice end, as in L06-access.
const OPEN = [null];

function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

function invalidAccess(key, value) {
  return new JqError(`Invalid path expression near attempt to access element ${dumpTrunc(key)} of ${dumpTrunc(value)}`);
}

function invalidIterate(value) {
  return new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(value)}`);
}

// A node kind with no path evaluator of its own: run it in value mode, each output keeping the input's path when
// it is the input's value, else no path (DESIGN.md "Path mode", the identity rule).
function* keepIdentical(outputs, pv) {
  for (const value of outputs) yield { path: identical(value, pv.value) ? pv.path : null, value };
}

function* pathsIdentity(_node, pv, _env) {
  yield { path: pv.path, value: pv.value };
}

function* pathsPipe(node, pv, env) {
  for (const pair of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, pair, env);
}

function* pathsComma(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
}

// One index or slice step on `pair`: the pair's path extended by `key`, and the value `get` reads there. A step
// whose own error an optional index or slice raises gives nothing; the invalid-path error still raises.
function* stepAccess(node, pair, key, get) {
  if (pair.path === null) throw invalidAccess(key, pair.value);
  let out;
  try {
    out = get(pair.value);
  } catch (err) {
    if (node.optional && err instanceof JqError) return;
    throw err;
  }
  yield { path: [...pair.path, key], value: out };
}

function* pathsIndex(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) {
    for (const pair of evaluatePaths(node.target, pv, env)) {
      yield* stepAccess(node, pair, key, (value) => indexValue(value, key));
    }
  }
}

function* pathsSlice(node, pv, env) {
  for (const from of node.from === null ? OPEN : evaluate(node.from, pv.value, env)) {
    for (const to of node.to === null ? OPEN : evaluate(node.to, pv.value, env)) {
      const key = newObject();
      key.start = from;
      key.end = to;
      for (const pair of evaluatePaths(node.target, pv, env)) {
        yield* stepAccess(node, pair, key, (value) => sliceValue(value, from, to));
      }
    }
  }
}

function* pathsIterate(node, pv, env) {
  for (const pair of evaluatePaths(node.target, pv, env)) {
    if (pair.path === null) throw invalidIterate(pair.value);
    let entries;
    try {
      entries = entriesOf(pair.value);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    for (const [key, value] of entries) yield { path: [...pair.path, key], value };
  }
}

function* pathsCall(node, pv, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, pv.value, env, (defEnv) => evaluatePaths(definition.body, pv, defEnv));
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new JqCompileError(`${node.name}/${node.args.length} is not defined`);
  if (builtin.paths !== undefined) {
    yield* builtin.paths(pv, node.args.map((arg) => ({ node: arg, env })), env);
    return;
  }
  if (builtin.body !== undefined) {
    const source = sourceDefinition(builtin);
    yield* callDefinition(source, node.args, pv.value, env, (defEnv) => evaluatePaths(source.body, pv, defEnv));
    return;
  }
  yield* keepIdentical(evaluate(node, pv.value, env), pv);
}

function* pathsFuncDef(node, pv, env) {
  const definition = { params: node.params, body: node.body, env: null };
  const nextEnv = env.withFunc(node.name, node.params.length, definition);
  definition.env = nextEnv;
  yield* evaluatePaths(node.rest, pv, nextEnv);
}

function* pathsBind(node, pv, env) {
  for (const value of evaluate(node.source, pv.value, env)) {
    yield* bindPatterns(node.patterns, value, env, (bound) => evaluatePaths(node.body, pv, bound));
  }
}

/** jq's getpath of one path array on one value (jq's jv_getpath, src/jv_aux.c at tag jq-1.8.2). */
export function getPath(value, path) {
  if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
  if (path.length > MAX_PATH_DEPTH) throw new JqError('Path too deep');
  let out = value;
  for (const key of path) out = indexValue(out, key);
  return out;
}

// The path arrays `path(node)` yields on `value` in `env`, with jq's "Invalid path expression with result ..."
// error for a result that is no path of the value.
export function* pathsOf(node, value, env) {
  for (const pair of evaluatePaths(node, { path: [], value }, env)) {
    if (pair.path === null) throw invalidResult(pair.value);
    yield pair.path;
  }
}

function* genPath(input, args, _env) {
  yield* pathsOf(args[0].node, input, args[0].env);
}

function getpathFn(input, path) {
  return getPath(input, path);
}

function* pathsGetpath(pv, args, _env) {
  for (const path of evaluate(args[0].node, pv.value, args[0].env)) {
    const value = getPath(pv.value, path);
    yield { path: pv.path === null ? null : [...pv.path, ...path], value };
  }
}

// Every path of `value` but its own, with the value at it, in jq's recurse order: jq's `paths` is
// `path(recurse) | select(length > 0)` (src/builtin.jq at tag jq-1.8.2), so a container comes before its children
// and children come in key order.
function* walkPaths(value, prefix) {
  if (!Array.isArray(value) && !isObject(value)) return;
  for (const [key, child] of entriesOf(value)) {
    const path = [...prefix, key];
    yield { path, value: child };
    yield* walkPaths(child, path);
  }
}

function* genPaths(input) {
  for (const { path } of walkPaths(input, [])) yield path;
}

function* genPathsFilter(input, args, _env) {
  const filter = args[0];
  // The filter runs on the input too (jq's `paths(f)` is `path(recurse | select(f)) | select(length > 0)`): its
  // errors propagate, and its outputs there are dropped with the input's path.
  for (const out of evaluate(filter.node, input, filter.env)) {
    if (truthy(out)) continue;
  }
  for (const { path, value } of walkPaths(input, [])) {
    for (const out of evaluate(filter.node, value, filter.env)) {
      if (truthy(out)) yield path;
    }
  }
}

definePaths('Identity', pathsIdentity);
definePaths('Pipe', pathsPipe);
definePaths('Comma', pathsComma);
definePaths('Index', pathsIndex);
definePaths('Slice', pathsSlice);
definePaths('Iterate', pathsIterate);
definePaths('Call', pathsCall);
definePaths('FuncDef', pathsFuncDef);
definePaths('Bind', pathsBind);
defineBuiltin({ name: 'path', arity: 1, gen: genPath });
defineBuiltin({ name: 'getpath', arity: 1, fn: getpathFn, paths: pathsGetpath });
defineBuiltin({ name: 'paths', arity: 0, gen: genPaths });
defineBuiltin({ name: 'paths', arity: 1, gen: genPathsFilter });
