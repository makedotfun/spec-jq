// L21-alternative: the alternative operator `a // b` (DESIGN.md "Leaves"), jq-1.8.2's gen_definedor
// (src/compile.c) as the manual's "Alternative" entry states it and as the binary behaves. `a // b` yields
// every output of `a` that is neither false nor null, in `a`'s order; only when `a` yields no such output at
// all -- an empty stream, or false and null only -- does it yield `b`'s outputs instead, on the same input.
// `b` is lazy: it runs only once `a`'s stream is exhausted without a keeper, so `(1, 2) // error` never
// raises. An error of `a` is not one of the outputs `//` drops: it propagates, after the outputs before it
// (`(1, error) // 99` gives 1, then raises), and an error of `b` propagates the same way. A `break` crosses
// the operator untouched, as it crosses `try`: nothing here catches anything.

import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { truthy } from '../core/value.js';

function parseAlternative(p, left, token) {
  return { kind: 'Alternative', left, right: p.parseRight(token) };
}

function* evaluateAlternative(node, input, env) {
  let found = false;
  for (const value of evaluate(node.left, input, env)) {
    if (truthy(value)) {
      found = true;
      yield value;
    }
  }
  if (!found) yield* evaluate(node.right, input, env);
}

defineSyntax('infix', '//', parseAlternative);
defineNode('Alternative', evaluateAlternative);
