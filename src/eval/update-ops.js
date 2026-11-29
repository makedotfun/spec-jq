// L31-update-ops: arithmetic update-assignment `+=`, `-=`, `*=`, `/=`, `%=` and `//=`. Its row is in DESIGN.md
// "Leaves"; path mode is DESIGN.md "Path mode". After jq-1.8.2's update assignment with an operator
// (src/compile.c gen_update_assign), ported from jq (MIT licence), messages to the letter.
//
// `a OP= b` is NOT `a |= . OP b`: the right side drives, outermost, on the ORIGINAL input. For each output `v`
// of `b` — `b` run on the input as it stands before the walk, its first pull before any path is looked at, so a
// right side that raises reports its error even when the left side is no path at all (`(1) += error("x")` raises
// "x", not the invalid-path error) — the whole walk runs once, on the value as updated so far, and yields one
// output: every path of `a` set to its value combined with `v` (`(.a, .a) += 1` adds twice, `(.a, .b) += (1, 2)`
// yields two outputs, `{"a":2,"b":11}` then `{"a":3,"b":12}`). A right side with no output yields nothing at
// all (`.a += empty` is no output, not a deletion — that is `|=`'s alone). A left side that yields a value that
// is no path raises jq's `Invalid path expression with result ...`, as `path(f)` does.
//
// The combined value is the operator itself on the value that sits at the path: `+=` is `add`, `-=` is
// `subtract`, `*=` is `multiply`, `/=` is `divide`, `%=` is `modulo` — the same functions the Binary node uses,
// so their errors are the operator's own (`null - 1` cannot be subtracted, `5 % 0` cannot be divided
// (remainder) because the divisor is zero). `//=` is the alternative on the two values: a current value that
// is neither false nor null stays, whatever `v` is, and a false or null one takes `v` — but `v` is still drawn
// for every output, so `.a //= (1, 2)` on `{"a":1}` yields `{"a":1}` twice and `.a //= error("x")` raises
// even when `.a` is already set. The right side sees the original input, never the value at the path:
// `.foo += .foo` on `{"foo":2}` is 4, and `(.a, .b) += .a` on `{"a":1,"b":10}` is `{"a":2,"b":11}`.

import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { add, subtract } from './additive.js';
import { divide, modulo, multiply } from './multiplicative.js';
import { getPath, pathsOf } from './paths.js';
import { setPath } from './setpath.js';

/** The binary operator of each arithmetic update-assignment, by its token. */
const OPERATORS = { '+=': add, '-=': subtract, '*=': multiply, '/=': divide, '%=': modulo };

/** The update-assignment of one right-side value: every path of `left` combined with `value` in turn. */
function updateWith(node, left, value, input, env) {
  let current = input;
  for (const path of pathsOf(left, input, env)) {
    const at = getPath(current, path);
    const next = node.op === '//='
      ? (at !== false && at !== null ? at : value)
      : OPERATORS[node.op](at, value);
    current = setPath(current, path, next);
  }
  return current;
}

// The right side outermost, on the original input: one whole updated input per output it yields.
function* evaluateUpdateOp(node, input, env) {
  for (const value of evaluate(node.right, input, env)) {
    yield updateWith(node, node.left, value, input, env);
  }
}

function parseUpdateOp(p, left, token) {
  return { kind: 'UpdateOp', op: token.value, left, right: p.parseRight(token) };
}

defineSyntax('infix', '+=', parseUpdateOp);
defineSyntax('infix', '-=', parseUpdateOp);
defineSyntax('infix', '*=', parseUpdateOp);
defineSyntax('infix', '/=', parseUpdateOp);
defineSyntax('infix', '%=', parseUpdateOp);
defineSyntax('infix', '//=', parseUpdateOp);
defineNode('UpdateOp', evaluateUpdateOp);
