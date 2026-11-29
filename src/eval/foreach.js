// L22-foreach: `foreach SOURCE as PATTERNS (INIT; UPDATE; EXTRACT)` and its two-argument form
// `foreach SOURCE as PATTERNS (INIT; UPDATE)` (DESIGN.md "Leaves").
//
// jq's state threading, probed against jq itself: for each output of INIT (run on the original input) the
// SOURCE runs afresh on the original input, and each of its items steps the state once. A step runs UPDATE
// with `.` set to the state and the item bound; every output of UPDATE is emitted — through EXTRACT, run on
// that output with the item still bound, when there is one, and the state itself when there is none — and
// the state the next item steps from is the LAST output of UPDATE. A step whose UPDATE yields nothing
// emits nothing and leaves the state null for the next step. An error in the SOURCE, the UPDATE
// or the EXTRACT aborts the whole foreach after the outputs already produced.

import { evaluate } from '../core/eval.js';
import { bindPatterns } from '../core/patterns.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { BINDING_POWER } from '../core/syntax.js';
import { parseBinder } from './variables.js';

function parseForeach(p) {
  const source = p.parseExpr(BINDING_POWER.as.bp);
  p.expect('as');
  const { patterns, scope } = parseBinder(p);
  p.expect('(');
  const init = p.parseQuery();
  p.expect(';');
  const update = p.withScope(scope, () => p.parseQuery());
  const extract = p.accept(';') ? p.withScope(scope, () => p.parseQuery()) : null;
  p.expect(')');
  return { kind: 'Foreach', source, patterns, init, update, extract };
}

function* evaluateForeach(node, input, env) {
  for (const initVal of evaluate(node.init, input, env)) {
    let state = initVal;
    for (const item of evaluate(node.source, input, env)) {
      let last = state;
      let stepped = false;
      yield* bindPatterns(node.patterns, item, env, function* step(bound) {
        for (const nextVal of evaluate(node.update, stepped ? last : state, bound)) {
          stepped = true;
          last = nextVal;
          yield* node.extract === null ? [nextVal] : evaluate(node.extract, nextVal, bound);
        }
      });
      state = stepped ? last : null;
    }
  }
}

defineSyntax('prefix', 'foreach', parseForeach);
defineNode('Foreach', evaluateForeach);
