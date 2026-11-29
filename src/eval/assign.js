// L30-assign: plain assignment `a = b`, one whole new value for each output of b (DESIGN.md "Leaves" and
// "Path mode"), after jq-1.8.2's `=` (src/compile.c gen_assign) and L28's setPath. The right side drives: for
// each output of b, run on the input, every path of a is set to that whole value, so one output per output of
// b. Its first output is read before any path is gathered, so `.[{}] = empty` yields nothing and raises
// nothing, and `.[{}] = error` raises the right side's error, not the path's (both probed on jq 1.8.2, as are
// `.[1,2] = (10, 20)` giving [0,10,10] then [0,20,20], and `.[0] = (.[1], .[2])` reading the original input).

import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { pathsOf } from './paths.js';
import { setPath } from './setpath.js';

function parseAssign(p, left, token) {
  return { kind: 'Assign', left, right: p.parseRight(token) };
}

function* evaluateAssign(node, input, env) {
  for (const value of evaluate(node.right, input, env)) {
    let out = input;
    for (const path of pathsOf(node.left, input, env)) out = setPath(out, path, value);
    yield out;
  }
}

defineSyntax('infix', '=', parseAssign);
defineNode('Assign', evaluateAssign);
