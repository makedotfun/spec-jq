// L29-update: update-assignment `a |= f` and the builtin map_values(f) (DESIGN.md "Leaves", "Path mode").
// The left side runs in path mode (L26's evaluatePaths) on the input, and the pairs are taken one at a
// time, in path mode's order. For each pair the right side runs on the value now at that path — read back
// with L26's getPath from the structure the updates so far have built, so a path named twice is updated
// twice (`(.[0], .[0]) |= .+1` on [5] is [7]) — and its FIRST output replaces the value there through
// L28's setPath: the rest of the right side is never pulled, so `(1, error("x"))` updates quietly. A
// right side with no output deletes the path instead, but the deletions are held back until every pair
// has been read and every replacement made, then taken together with L28's deletePaths against the
// positions the paths named: `.[0,1] |= empty` on [0,1,2,3] is [2,3], and a replacement under a path
// another pair deletes still lands before the deletion (`(.[0], .[1]) |= if . == 0 then empty else .+10
// end` on [0,1,2] is [11,2]). A pair that is no path of the input raises jq's invalid-path message, as
// path(f) does. Nothing is mutated: setPath and deletePaths build new containers.
//
// map_values(f) is jq's own definition, `.[] |= f`, carried out on a synthetic Update node whose left
// side is `.[]` and whose right side is the argument in its caller's env — so its errors are the update's
// own (`map_values(.+1)` on 1 is "Cannot iterate over number (1)", from path mode's iteration step).

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate, evaluatePaths } from '../core/eval.js';
import { defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { getPath } from './paths.js';
import { deletePaths, setPath } from './setpath.js';

function parseUpdate(p, left, token) {
  return { kind: 'Update', left, right: p.parseRight(token) };
}

// A non-path that reaches the end of an update raises the message path(f) raises (DESIGN.md "Path mode").
function invalidResult(value) {
  return new JqError(`Invalid path expression with result ${dumpTrunc(value)}`);
}

// The first output of the right side on `value`, or no output at all; later outputs are never pulled.
function firstOutput(node, value, env) {
  for (const out of evaluate(node, value, env)) return { found: true, value: out };
  return { found: false };
}

function* evaluateUpdate(node, input, env) {
  let result = input;
  const deletions = [];
  for (const pv of evaluatePaths(node.left, { path: [], value: input }, env)) {
    if (pv.path === null) throw invalidResult(pv.value);
    const first = firstOutput(node.right, getPath(result, pv.path), env);
    if (first.found) result = setPath(result, pv.path, first.value);
    else deletions.push(pv.path);
  }
  if (deletions.length > 0) result = deletePaths(result, deletions);
  yield result;
}

defineSyntax('infix', '|=', parseUpdate);
defineNode('Update', evaluateUpdate);

defineBuiltin({
  name: 'map_values',
  arity: 1,
  gen: function* mapValues(input, args) {
    const left = { kind: 'Iterate', target: { kind: 'Identity' } };
    yield* evaluate({ kind: 'Update', left, right: args[0].node }, input, args[0].env);
  },
});
