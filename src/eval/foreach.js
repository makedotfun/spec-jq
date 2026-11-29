// L22-foreach: `foreach SOURCE as PATTERNS (INIT; UPDATE)` and `(INIT; UPDATE; EXTRACT)` (DESIGN.md "Leaves").
// Like reduce, but every update output becomes the state and yields EXTRACT run on it (the state itself when no
// extract is given); the source is re-run on the original input for each INIT output.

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
  const parts = [p.parseQuery()];
  p.expect(';');
  parts.push(p.withScope(scope, () => p.parseQuery()));
  if (p.accept(';')) parts.push(p.withScope(scope, () => p.parseQuery()));
  p.expect(')');
  return { kind: 'Foreach', source, patterns, init: parts[0], update: parts[1], extract: parts[2] ?? null };
}

function* evaluateForeach(node, input, env) {
  for (const initValue of evaluate(node.init, input, env)) {
    let state = initValue;
    for (const item of evaluate(node.source, input, env)) {
      const steps = bindPatterns(node.patterns, item, env, function* (bound) {
        const prev = state;
        state = null;
        for (const next of evaluate(node.update, prev, bound)) yield [next, bound];
      });
      for (const [next, bound] of steps) {
        state = next;
        if (node.extract === null) yield state;
        else yield* evaluate(node.extract, state, bound);
      }
    }
  }
}

defineSyntax('prefix', 'foreach', parseForeach);
defineNode('Foreach', evaluateForeach);
