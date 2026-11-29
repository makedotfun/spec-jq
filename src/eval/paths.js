// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`,
// `,`, access, slices, iteration, calls, `as` and def. Its row is in DESIGN.md "Leaves"; path mode is DESIGN.md
// "Path mode". A path pair is {path, value}: `path` an array of keys (numbers, strings, and {start, end} objects
// for slices), or null when the output is no path of the input. A key, slice bound or filter argument is evaluated
// in value mode on the pair's value; the target of an access, and the body of a pipe, comma, call or def, run in
// path mode. `as` binds its source's values (value mode) and runs its body in path mode on the binder's own pair.

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { argCombos, evaluate, evaluatePaths } from '../core/eval.js';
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

// The key jq's gen_slice_index builds for `.[from:to]`, as L06-access builds it.
function sliceKey(from, to) {
  const slice = newObject();
  slice.start = from;
  slice.end = to;
  return slice;
}

// The [path, value] pairs of one level of `value` under `prefix`, in order.
function childrenOf(value, prefix) {
  if (Array.isArray(value)) return value.map((v, i) => ({ path: [...prefix, i], value: v }));
  if (isObject(value)) return Object.keys(value).map((k) => ({ path: [...prefix, k], value: value[k] }));
  return [];
}

// Every path of `value` but its own, in depth-first order: a path, then its children, in order.
function* allPaths(value) {
  const stack = childrenOf(value, []).reverse();
  while (stack.length > 0) {
    const item = stack.pop();
    yield item.path;
    const kids = childrenOf(item.value, item.path);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
}

function* identityPaths(_node, pv, _env) {
  yield pv;
}

function* pipePaths(node, pv, env) {
  for (const pair of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, pair, env);
}

function* commaPaths(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
}

function* indexPaths(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) {
    yield* stepPairs(evaluatePaths(node.target, pv, env), key, node.optional);
  }
}

function* slicePaths(node, pv, env) {
  const OPEN = [null];
  for (const from of node.from === null ? OPEN : evaluate(node.from, pv.value, env)) {
    for (const to of node.to === null ? OPEN : evaluate(node.to, pv.value, env)) {
      yield* stepPairs(evaluatePaths(node.target, pv, env), sliceKey(from, to), node.optional);
    }
  }
}

// Indexing each pair's value by `key` in path mode: the pair's path plus the key, or the errors jq raises. An
// optional step drops only its own error; a pair that is no path always raises.
function* stepPairs(pairs, key, optional) {
  for (const pair of pairs) {
    if (pair.path === null) throw invalidElement(key, pair.value);
    let out;
    try {
      out = indexValue(pair.value, key);
    } catch (err) {
      if (optional && err instanceof JqError) continue;
      throw err;
    }
    yield { path: [...pair.path, key], value: out };
  }
}

function* iteratePaths(node, pv, env) {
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

function* callPaths(node, pv, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, pv.value, env, (defEnv) => evaluatePaths(definition.body, pv, defEnv));
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new JqCompileError(`${node.name}/${node.args.length} is not defined`);
  const args = node.args.map((arg) => ({ node: arg, env }));
  if (builtin.paths !== undefined) {
    yield* builtin.paths(pv, args, env);
    return;
  }
  if (builtin.fn !== undefined) {
    for (const tuple of argCombos(node.args, pv.value, env)) {
      const value = builtin.fn(pv.value, ...tuple);
      yield { path: identical(value, pv.value) ? pv.path : null, value };
    }
    return;
  }
  if (builtin.gen !== undefined) {
    for (const value of builtin.gen(pv.value, args, env)) {
      yield { path: identical(value, pv.value) ? pv.path : null, value };
    }
    return;
  }
  const source = sourceDefinition(builtin);
  yield* callDefinition(source, node.args, pv.value, env, (defEnv) => evaluatePaths(source.body, pv, defEnv));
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

definePaths('Identity', identityPaths);
definePaths('Pipe', pipePaths);
definePaths('Comma', commaPaths);
definePaths('Index', indexPaths);
definePaths('Slice', slicePaths);
definePaths('Iterate', iteratePaths);
definePaths('Call', callPaths);
definePaths('FuncDef', funcDefPaths);
definePaths('Bind', bindPaths);

defineBuiltin({
  name: 'path',
  arity: 1,
  gen: function* pathBuiltin(input, args, env) {
    yield* pathsOf(args[0].node, input, args[0].env);
  },
});

defineBuiltin({
  name: 'getpath',
  arity: 1,
  fn: (input, path) => {
    if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
    return getPath(input, path);
  },
  paths: function* getpathPaths(pv, args, env) {
    for (const path of evaluate(args[0].node, pv.value, args[0].env)) {
      if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
      yield { path, value: getPath(pv.value, path) };
    }
  },
});

defineBuiltin({
  name: 'paths',
  arity: 0,
  gen: function* pathsBuiltin(input) {
    yield* allPaths(input);
  },
});

defineBuiltin({
  name: 'paths',
  arity: 1,
  gen: function* pathsFiltered(input, args, env) {
    for (const path of allPaths(input)) {
      const value = getPath(input, path);
      for (const out of evaluate(args[0].node, value, args[0].env)) {
        if (truthy(out)) yield path;
      }
    }
  },
});

/** jq's getpath of one path array on one value. */
export function getPath(value, path) {
  let out = value;
  for (const key of path) out = indexValue(out, key);
  return out;
}

/** The path arrays `path(node)` yields on `value` in `env`, with jq's "Invalid path expression with result ..." error for a result that is no path. */
export function* pathsOf(node, value, env) {
  for (const pair of evaluatePaths(node, { path: [], value }, env)) {
    if (pair.path === null) throw new JqError(`Invalid path expression with result ${dumpTrunc(pair.value)}`);
    yield pair.path;
  }
}
