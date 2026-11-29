// L26-paths: path expressions, the builtins path(f), getpath(p), paths and paths(f), and path mode for `.`, `|`,
// `,`, access, slices, iteration, calls, `as` and def (DESIGN.md "Path mode"). In path mode each output is a pair
// pv = {path, value}: the path of the input the output sits at (an array of keys; a slice step is its {start, end}
// object), or null when the output is no path of the input, and the value there (null when absent). An index or
// iteration step that meets a non-path raises jq's "Invalid path expression near attempt to ..."; a non-path that
// reaches the end of path(f) raises "Invalid path expression with result ...". Each <...> is dumpTrunc's text.
//
// The steps mirror the value evaluators of L06/L07: an index or slice runs its key (or its bounds, the start
// outermost) in value mode on the pair's value before the term, so the key's outputs are outermost and the term's
// fastest. A step's own error (what indexValue or entriesOf raises) propagates, or is dropped by an optional step;
// the invalid-path errors are not a step's own and raise before the step runs, optional or not.

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { argCombos, evaluate, evaluatePaths } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, defineBuiltin, definePaths } from '../core/registry.js';
import { identical, isObject, newObject, truthy, typeOf } from '../core/value.js';
import { indexValue } from './access.js';
import { callDefinition, sourceDefinition } from './call.js';
import { entriesOf } from './iterate.js';

function invalidAccess(key, value) {
  return new JqError(`Invalid path expression near attempt to access element ${dumpTrunc(key)} of ${dumpTrunc(value)}`);
}

function invalidIterate(value) {
  return new JqError(`Invalid path expression near attempt to iterate through ${dumpTrunc(value)}`);
}

function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

// --- the path evaluators ------------------------------------------------------------------------------------------------

definePaths('Identity', function* identity(_node, pv) {
  yield pv;
});

definePaths('Pipe', function* pipe(node, pv, env) {
  for (const mid of evaluatePaths(node.left, pv, env)) yield* evaluatePaths(node.right, mid, env);
});

definePaths('Comma', function* comma(node, pv, env) {
  yield* evaluatePaths(node.left, pv, env);
  yield* evaluatePaths(node.right, pv, env);
});

// One access step onto `target`'s pairs by `key`: the shared body of Index and Slice.
function* accessStep(node, target, pv, env, key) {
  for (const targetPv of evaluatePaths(target, pv, env)) {
    if (targetPv.path === null) throw invalidAccess(key, targetPv.value);
    let value;
    try {
      value = indexValue(targetPv.value, key);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    yield { path: [...targetPv.path, key], value };
  }
}

definePaths('Index', function* index(node, pv, env) {
  for (const key of evaluate(node.key, pv.value, env)) yield* accessStep(node, node.target, pv, env, key);
});

// The key jq's gen_slice_index builds for `.[from:to]` (the same object L06's sliceValue indexes by).
function sliceKey(from, to) {
  const key = newObject();
  key.start = from;
  key.end = to;
  return key;
}

const OPEN = [null];

definePaths('Slice', function* slice(node, pv, env) {
  for (const from of node.from === null ? OPEN : evaluate(node.from, pv.value, env)) {
    for (const to of node.to === null ? OPEN : evaluate(node.to, pv.value, env)) {
      yield* accessStep(node, node.target, pv, env, sliceKey(from, to));
    }
  }
});

definePaths('Iterate', function* iterate(node, pv, env) {
  for (const targetPv of evaluatePaths(node.target, pv, env)) {
    if (targetPv.path === null) throw invalidIterate(targetPv.value);
    if (node.optional && !Array.isArray(targetPv.value) && !isObject(targetPv.value)) continue;
    for (const [key, value] of entriesOf(targetPv.value)) {
      yield { path: [...targetPv.path, key], value };
    }
  }
});

// jq's identity rule, for a call with no path mode of its own: the node runs in value mode on pv.value, and each
// output keeps pv.path when it is identical to pv.value, else it is no path.
function* identityPairs(outputs, pv) {
  for (const value of outputs) yield { path: identical(value, pv.value) ? pv.path : null, value };
}

function* callPaths(node, pv, env) {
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
  if (builtin.body !== undefined) {
    const source = sourceDefinition(builtin);
    yield* callDefinition(source, node.args, pv.value, env, (bound) => evaluatePaths(source.body, pv, bound));
    return;
  }
  if (builtin.fn !== undefined) {
    for (const args of argCombos(node.args, pv.value, env)) {
      yield* identityPairs([builtin.fn(pv.value, ...args)], pv);
    }
    return;
  }
  const args = node.args.map((arg) => ({ node: arg, env }));
  yield* identityPairs(builtin.gen(pv.value, args, env), pv);
}

definePaths('Call', callPaths);

definePaths('FuncDef', function* funcDef(node, pv, env) {
  const definition = { params: node.params, body: node.body, env: null };
  const nextEnv = env.withFunc(node.name, node.params.length, definition);
  definition.env = nextEnv;
  yield* evaluatePaths(node.rest, pv, nextEnv);
});

definePaths('Bind', function* bind(node, pv, env) {
  for (const value of evaluate(node.source, pv.value, env)) {
    yield* bindPatterns(node.patterns, value, env, (bound) => evaluatePaths(node.body, pv, bound));
  }
});

// --- getpath ------------------------------------------------------------------------------------------------------------

// One step of jq's jv_getpath (f_getpath in builtin.c): the walks plain indexing also makes. The rest raise the
// same message as plain indexing in 1.8.2 — `Cannot index <value type> with <key type> (<key>)`, the key's
// dumpTrunc in parentheses for every key type, strings included: L06's indexError form. (The un-parenthesised
// text this leaf first wrote was jq 1.7's; 1.8.2 has no separate getpath form.)
function getStep(value, key) {
  const vt = typeOf(value);
  const kt = typeOf(key);
  const walkable =
    (vt === 'object' && kt === 'string') ||
    (vt === 'array' && (kt === 'number' || kt === 'object' || kt === 'array')) ||
    (vt === 'string' && kt === 'object') ||
    (vt === 'null' && (kt === 'string' || kt === 'number' || kt === 'object'));
  if (walkable) return indexValue(value, key);
  throw new JqError(`Cannot index ${vt} with ${kt} (${dumpTrunc(key)})`);
}

// The deepest path jq-1.8.2 will walk: a path of 10000 components is walked, 10001 is "Path too deep"
// (jv_getpath's own check, the same one L28's setpath and delpaths carry). It fires before any walking, so
// it beats every step error and every bad path element, however the path was built; only the not-an-array
// refusal precedes it, a path that is not an array having no length to refuse.
const MAX_PATH_DEPTH = 10000;

/** getPath(value, path): jq's getpath of one path array on one value. */
export function getPath(value, path) {
  if (!Array.isArray(path)) throw new JqError('Path must be specified as an array');
  if (path.length > MAX_PATH_DEPTH) throw new JqError('Path too deep');
  let current = value;
  for (const key of path) current = getStep(current, key);
  return current;
}

// --- path(f) and paths --------------------------------------------------------------------------------------------------

/** pathsOf(node, value, env): the path arrays `path(node)` yields on `value` in `env`. */
export function* pathsOf(node, value, env) {
  for (const pv of evaluatePaths(node, { path: [], value }, env)) {
    if (pv.path === null) throw invalidResult(pv.value);
    yield pv.path;
  }
}

// Every path of `value` under `base`, depth-first, a path before the paths inside it; the base itself is not
// yielded, so walkPaths(input, []) is jq's `paths`.
function* walkPaths(value, base) {
  if (!Array.isArray(value) && !isObject(value)) return;
  for (const [key, child] of entriesOf(value)) {
    const path = [...base, key];
    yield path;
    yield* walkPaths(child, path);
  }
}

defineBuiltin({ name: 'path', arity: 1, gen: (_input, args) => pathsOf(args[0].node, _input, args[0].env) });

defineBuiltin({
  name: 'getpath',
  arity: 1,
  gen: function* getpath(input, args) {
    for (const path of evaluate(args[0].node, input, args[0].env)) yield getPath(input, path);
  },
  paths: function* getpathPaths(pv, args) {
    for (const path of evaluate(args[0].node, pv.value, args[0].env)) {
      const value = getPath(pv.value, path);
      yield { path: pv.path === null ? null : [...pv.path, ...path], value };
    }
  },
});

defineBuiltin({ name: 'paths', arity: 0, gen: (input) => walkPaths(input, []) });

defineBuiltin({
  name: 'paths',
  arity: 1,
  gen: function* pathsFiltered(input, args) {
    for (const path of walkPaths(input, [])) {
      for (const out of evaluate(args[0].node, getPath(input, path), args[0].env)) {
        if (truthy(out)) yield path;
      }
    }
  },
});
