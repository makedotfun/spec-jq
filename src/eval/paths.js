// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`, `,`,
// access, slices, iteration, calls, `as` and def. Its row is in DESIGN.md "Leaves"; path mode is DESIGN.md "Path
// mode". A path-mode evaluator yields {path, value} pairs: `path` an array of keys (numbers, strings, and {start, end}
// objects for slices), or null when the output is no path of the input. `path(f)` yields the paths and raises jq's
// "Invalid path expression with result ..." for a non-path; an index, a slice or an iteration over a non-path raises
// jq's "Invalid path expression near attempt to ..." instead. A builtin with a `paths` generator of its own runs it;
// one without follows the identity rule (its value-mode outputs keep the input's path when identical to the input).
// `getpath` yields the input path plus its argument; `paths` walks every value below the input, `paths(f)` the ones
// whose value makes `f` truthy, once per truthy output, root included for the check but never yielded.

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, defineBuiltin, definePaths } from '../core/registry.js';
import { identical, isObject, objectOf, truthy } from '../core/value.js';
import { indexValue } from './access.js';
import { callDefinition, sourceDefinition } from './call.js';
import { entriesOf } from './iterate.js';

const OPEN = [null];

function invalidAccess(key, value) {
  return new JqError(`Invalid path expression near attempt to access element ${dumpTrunc(key)} of ${dumpTrunc(value)}`);
}

function invalidIterate(value) {
  return new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(value)}`);
}

function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

// The identity rule for a node kind with no path evaluator of its own, used where the core cannot apply it because
// Call does have one: each value-mode output keeps the input's path when identical to the input's value.
function* keepWhenIdentical(node, pv, env) {
  for (const value of evaluate(node, pv.value, env)) {
    const path = identical(value, pv.value) ? pv.path : null;
    yield { path, value };
  }
}

// The {start, end} key a slice `.[from:to]` carries in a path, the evaluated bounds as they are, null for an open end.
function sliceKey(from, to) {
  return objectOf([['start', from], ['end', to]]);
}

// One indexed step in path mode: the target in path mode, each pair indexed by `key`, its path extended by it. A
// non-path pair raises the invalid-path error (never the step's own error, so an optional step still raises it); a
// step's own indexing error is dropped only by an optional step.
function* indexEach(node, pv, env, key) {
  for (const pair of evaluatePaths(node.target, pv, env)) {
    if (pair.path === null) throw invalidAccess(key, pair.value);
    let out;
    try {
      out = indexValue(pair.value, key);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    yield { path: [...pair.path, key], value: out };
  }
}

function* pathsIdentity(_node, pv) {
  yield pv;
}

function* pathsPipe(node, pv, env) {
  for (const pair of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, pair, env);
}

function* pathsComma(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
}

// The key (or the bounds, the start outermost) runs on the input before the term, as in value mode.
function* pathsIndex(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) yield* indexEach(node, pv, env, key);
}

function* pathsSlice(node, pv, env) {
  for (const from of node.from === null ? OPEN : evaluate(node.from, pv.value, env)) {
    for (const to of node.to === null ? OPEN : evaluate(node.to, pv.value, env)) {
      yield* indexEach(node, pv, env, sliceKey(from, to));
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

// A call in path mode: a user definition (or a filter parameter) runs its body in path mode, its `$` arguments bound
// from the values their nodes yield on the call's input; a jq-source builtin likewise; a builtin with a `paths`
// generator runs it; any other builtin follows the identity rule.
function* pathsCall(node, pv, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, pv.value, env, (bound) => evaluatePaths(definition.body, pv, bound));
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new JqCompileError(`${node.name}/${node.args.length} is not defined`);
  if (builtin.paths !== undefined) {
    yield* builtin.paths(pv, node.args.map((arg) => ({ node: arg, env })), env);
    return;
  }
  if (builtin.fn !== undefined || builtin.gen !== undefined) {
    yield* keepWhenIdentical(node, pv, env);
    return;
  }
  const source = sourceDefinition(builtin);
  yield* callDefinition(source, node.args, pv.value, env, (bound) => evaluatePaths(source.body, pv, bound));
}

function* pathsFuncDef(node, pv, env) {
  const definition = { params: node.params, body: node.body, env: null };
  const nextEnv = env.withFunc(node.name, node.params.length, definition);
  definition.env = nextEnv;
  yield* evaluatePaths(node.rest, pv, nextEnv);
}

// A binder in path mode: its source runs in value mode (a value-mode error there stays one), its patterns bind each
// output's value, and its body runs in path mode on the binder's own pair, not the source's.
function* pathsBind(node, pv, env) {
  for (const value of evaluate(node.source, pv.value, env)) {
    yield* bindPatterns(node.patterns, value, env, (bound) => evaluatePaths(node.body, pv, bound));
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

function* genPath(input, args, _env) {
  for (const pair of evaluatePaths(args[0].node, { path: [], value: input }, args[0].env)) {
    if (pair.path === null) throw invalidResult(pair.value);
    yield pair.path;
  }
}

defineBuiltin({ name: 'path', arity: 1, gen: genPath });

// getpath in path mode yields the input's path plus its argument path, or no path when the input has none.
function* pathsGetpath(pv, args, _env) {
  for (const path of evaluate(args[0].node, pv.value, args[0].env)) {
    const value = getPath(pv.value, path);
    yield { path: pv.path === null ? null : [...pv.path, ...path], value };
  }
}

defineBuiltin({ name: 'getpath', arity: 1, fn: (input, path) => getPath(input, path), paths: pathsGetpath });

// Every {path, value} of `value` and everything below it, the value itself first, then its children depth-first.
function* walkPaths(value, path) {
  yield { path, value };
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) yield* walkPaths(value[i], [...path, i]);
  } else if (isObject(value)) {
    for (const key of Object.keys(value)) yield* walkPaths(value[key], [...path, key]);
  }
}

function* genPaths(input, args, _env) {
  if (args.length === 0) {
    for (const pair of walkPaths(input, [])) {
      if (pair.path.length > 0) yield pair.path;
    }
    return;
  }
  for (const pair of walkPaths(input, [])) {
    for (const out of evaluate(args[0].node, pair.value, args[0].env)) {
      if (truthy(out) && pair.path.length > 0) yield pair.path;
    }
  }
}

defineBuiltin({ name: 'paths', arity: 0, gen: genPaths });
defineBuiltin({ name: 'paths', arity: 1, gen: genPaths });

// getPath(value, path): jq's getpath of one path array on one value.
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
  for (const pair of evaluatePaths(node, { path: [], value }, env)) {
    if (pair.path === null) throw invalidResult(pair.value);
    out.push(pair.path);
  }
  return out;
}
