// L29-update: update-assignment `a |= f` (the update's first output only; an empty update deletes the path)
// and the builtin map_values(f). Its row is in DESIGN.md "Leaves"; path mode is DESIGN.md "Path mode".
// After jq-1.8.2's update assignment (src/compile.c gen_update_assign, src/jv_aux.c jv_setpath and jv_delpaths),
// ported from jq (MIT licence), messages to the letter.
//
// `a |= f` walks the paths of `a` lazily, one at a time, on the input as it stands: the path list is not
// collected first, so a path whose update raises stops the walk before a later path is even looked at
// (`(.a, .b.c) |= error("x")` raises "x", not the index error of `.b.c`). For each path, `f` runs on the
// value that sits there in the value as updated so far, and only its first output is taken, `f` run no
// further (`.a |= (1, error("x"))` sets 1; `(.a, .a) |= .+1` adds twice). A path where `f` has no output is
// queued for deletion, and every such path is deleted together at the end (deletePaths sorts them, so
// `.foo[1,4,2,3] |= empty` drops all four at once and `.[] |= empty` gives `[]`); `. |= empty` deletes
// the root and gives null. A left side that yields a value that is no path raises jq's
// `Invalid path expression with result ...` (the identity rule's non-path), as `path(f)` does.
//
// map_values(f) is jq's own definition, `.[] |= f`, so it shares the walk: on a non-iterable it raises
// `Cannot iterate over <type> (<value>)`, on an object it maps the values in key order, and an empty
// update deletes that member.

import { evaluate, evaluatePaths } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { getPath } from './paths.js';
import { deletePaths, setPath } from './setpath.js';

// The `a |= f` walk over the paths of `left`, `right` run in `env`: each path's update on the value as
// updated so far, deletions together at the end, a single output (or a thrown JqError).
function* updatePaths(left, right, input, env) {
  let current = input;
  const deletes = [];
  for (const pv of evaluatePaths(left, { path: [], value: input }, env)) {
    if (pv.path === null) throw new JqError(`Invalid path expression with result ${dumpTrunc(pv.value)}`);
    const at = getPath(current, pv.path);
    let first;
    let found = false;
    for (const out of evaluate(right, at, env)) {
      first = out;
      found = true;
      break;
    }
    if (found) current = setPath(current, pv.path, first);
    else deletes.push(pv.path);
  }
  if (deletes.length > 0) current = deletePaths(current, deletes);
  yield current;
}

function parseUpdate(p, left, token) {
  return { kind: 'Update', left, right: p.parseRight(token) };
}

function* evaluateUpdate(node, input, env) {
  yield* updatePaths(node.left, node.right, input, env);
}

// map_values(f): `.[] |= f` (src/builtin.jq), the filter argument in its own env.
const iterateSelf = { kind: 'Iterate', target: { kind: 'Identity' } };

function* mapValues(input, args, _env) {
  yield* updatePaths(iterateSelf, args[0].node, input, args[0].env);
}

defineSyntax('infix', '|=', parseUpdate);
defineNode('Update', evaluateUpdate);
defineBuiltin({ name: 'map_values', arity: 1, gen: mapValues });
