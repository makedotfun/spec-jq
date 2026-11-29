// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`,
// `,`, access, slices, iteration, calls, `as` and def (DESIGN.md "Path mode" and "Leaves"), after jq-1.8.2's
// path tracking (src/compile.c gen_path, src/execute.c PATH_BEGIN / PATH_END) and its getpath/paths builtins
// (src/builtin.c), MIT licence.
//
// Path mode: evaluatePaths(node, pv, env) yields {path, value} pairs, `path` an array of keys (numbers, strings,
// and {start, end} slice objects), or null for a value that is no path of the input. A non-path that reaches an
// index, a slice, an iteration or the end of path(f) raises jq's invalid-path-expression errors. An optional
// Index, Slice or Iterate suppresses only its own error, never an invalid-path error: the path is checked before
// the value is indexed. A node kind with no path evaluator here (Binary, Literal, Template, Var, and the kinds
// L27 owns) follows core/eval.js's identity rule.

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { argCombos, evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, defineBuiltin, definePaths } from '../core/registry.js';
import { identical, isObject, newObject, truthy } from '../core/value.js';
import { indexValue } from './access.js';
import { entriesOf } from './iterate.js';
import { callDefinition, sourceDefinition } from './call.js';

function invalidAccess(key, value) {
  return new JqError(`Invalid path expression near attempt to access element ${dumpTrunc(key)} of ${dumpTrunc(value)}`);
}

function invalidIterate(value) {
  return new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(value)}`);
}

function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

// The key jq's gen_slice_index builds for `.[from:to]` (src/eval/access.js sliceKey): an open end is null.
function sliceKey(from, to) {
  const slice = newObject();
  slice.start = from;
  slice.end = to;
  return slice;
}

/** getPath(value, path): jq's getpath of one path array on one value. A missing key is null; a step that cannot be
 * indexed throws jq's Cannot index error, and a path that is no array throws "Path must be specified as an array". */
export function getPath(value, path) {
  if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
  let cur = value;
  for (const key of path) cur = indexValue(cur, key);
  return cur;
}

/** pathsOf(node, value, env): the path arrays `path(node)` yields on `value` in `env`, with jq's "Invalid path
 * expression with result ..." error for a result that is no path. */
export function* pathsOf(node, value, env) {
  for (const pair of evaluatePaths(node, { path: [], value }, env)) {
    if (pair.path === null) throw invalidResult(pair.value);
    yield pair.path;
  }
}

// --- path evaluators ----------------------------------------------------------------------------------------------

definePaths('Identity', function* pathsIdentity(_node, pv) {
  yield pv;
});

definePaths('Pipe', function* pathsPipe(node, pv, env) {
  for (const pair of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, pair, env);
});

definePaths('Comma', function* pathsComma(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
});

definePaths('Index', function* pathsIndex(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) {
    for (const pair of evaluatePaths(node.target, pv, env)) {
      yield* stepPair(pair, key, node.optional);
    }
  }
});

definePaths('Slice', function* pathsSlice(node, pv, env) {
  const OPEN = [null];
  for (const from of node.from === null ? OPEN : evaluate(node.from, pv.value, env)) {
    for (const to of node.to === null ? OPEN : evaluate(node.to, pv.value, env)) {
      const key = sliceKey(from, to);
      for (const pair of evaluatePaths(node.target, pv, env)) {
        yield* stepPair(pair, key, node.optional);
      }
    }
  }
});

// Index `pair` by `key` in path mode: append the key to the path, raise the invalid-path error when the value is no
// path, and suppress the index's own error when the step is optional.
function* stepPair(pair, key, optional) {
  if (pair.path === null) throw invalidAccess(key, pair.value);
  let out;
  try {
    out = indexValue(pair.value, key);
  } catch (err) {
    if (optional && err instanceof JqError) return;
    throw err;
  }
  yield { path: [...pair.path, key], value: out };
}

definePaths('Iterate', function* pathsIterate(node, pv, env) {
  for (const pair of evaluatePaths(node.target, pv, env)) {
    if (pair.path === null) throw invalidIterate(pair.value);
    if (node.optional && !Array.isArray(pair.value) && !isObject(pair.value)) continue;
    for (const [key, value] of entriesOf(pair.value)) yield { path: [...pair.path, key], value };
  }
});

// A `fn` builtin's outputs, for the identity-rule fallback of a call with no `paths` entry.
function* callFnOutputs(builtin, node, pv, env) {
  for (const args of argCombos(node.args, pv.value, env)) yield builtin.fn(pv.value, ...args);
}

definePaths('Call', function* pathsCall(node, pv, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, pv.value, env, (defEnv) =>
      evaluatePaths(definition.body, pv, defEnv));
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
    const def = sourceDefinition(builtin);
    yield* callDefinition(def, node.args, pv.value, env, (defEnv) => evaluatePaths(def.body, pv, defEnv));
    return;
  }
  const outputs =
    builtin.fn !== undefined ? callFnOutputs(builtin, node, pv, env) : builtin.gen(pv.value, args, env);
  for (const value of outputs) {
    yield { path: identical(value, pv.value) ? pv.path : null, value };
  }
});

definePaths('FuncDef', function* pathsFuncDef(node, pv, env) {
  const definition = { params: node.params, body: node.body, env: null };
  const nextEnv = env.withFunc(node.name, node.params.length, definition);
  definition.env = nextEnv;
  yield* evaluatePaths(node.rest, pv, nextEnv);
});

definePaths('Bind', function* pathsBind(node, pv, env) {
  for (const value of evaluate(node.source, pv.value, env)) {
    yield* bindPatterns(node.patterns, value, env, (bound) => evaluatePaths(node.body, pv, bound));
  }
});

// --- builtins -------------------------------------------------------------------------------------------------------

defineBuiltin({
  name: 'path',
  arity: 1,
  gen: function* pathGen(input, args, _env) {
    yield* pathsOf(args[0].node, input, args[0].env);
  },
});

function* getpathPaths(pv, args, _env) {
  for (const path of evaluate(args[0].node, pv.value, args[0].env)) {
    const value = getPath(pv.value, path);
    yield { path: pv.path === null ? null : [...pv.path, ...path], value };
  }
}

defineBuiltin({
  name: 'getpath',
  arity: 1,
  fn: (input, path) => getPath(input, path),
  paths: getpathPaths,
});

// Every descendant's [path, value], in jq's pre-order: a child's path, then the child's own descendants.
function* allPaths(value, path) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const child = [...path, i];
      yield [child, value[i]];
      yield* allPaths(value[i], child);
    }
  } else if (isObject(value)) {
    for (const key of Object.keys(value)) {
      const child = [...path, key];
      yield [child, value[key]];
      yield* allPaths(value[key], child);
    }
  }
}

defineBuiltin({
  name: 'paths',
  arity: 0,
  gen: function* pathsGen(input) {
    for (const [path] of allPaths(input, [])) yield path;
  },
});

defineBuiltin({
  name: 'paths',
  arity: 1,
  gen: function* pathsFilterGen(input, args, _env) {
    for (const [path, value] of allPaths(input, [])) {
      for (const out of evaluate(args[0].node, value, args[0].env)) {
        if (truthy(out)) yield path;
      }
    }
  },
});
