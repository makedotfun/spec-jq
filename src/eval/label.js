// L23-label-break: `label $name | Q` and `break $name` (DESIGN.md "Leaves"), after jq-1.8.2's gen_label and
// gen_break (src/compile.c) and its BREAK opcode (src/execute.c), MIT licence. The label runs its body; a
// `break $name` inside it throws core's Break, carrying the unique id this entry of the label bound in the
// environment, and the label stops its body there, keeping the outputs already produced. A Break is not a
// JqError, so no `try` catches it on the way out, and an outer label of another name lets it pass. The name is
// resolved while parsing: a break no enclosing label binds is a JqCompileError, except in a def body, where,
// as for an unknown call (L12-call), the name goes to the scope's `*unresolved` sink and fails only if the def
// is ever reached (L16-def).

import { Break } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';

const MARK = true;

function parseLabel(p) {
  const name = p.expect('binding').value;
  p.expect('|');
  const body = p.withScope(p.scope.withLabel(name, MARK), () => p.parseQuery());
  return { kind: 'Label', name, body };
}

function parseBreak(p) {
  const name = p.expect('binding').value;
  if (p.scope.getLabel(name) === undefined) {
    const message = `$${name} is not defined`;
    const sink = p.scope.getVar('*unresolved');
    if (!Array.isArray(sink)) p.fail(message);
    sink.push(message);
  }
  return { kind: 'Break', name };
}

function* evaluateLabel(node, input, env) {
  const id = {};
  const outputs = evaluate(node.body, input, env.withLabel(node.name, id))[Symbol.iterator]();
  for (;;) {
    let step;
    try {
      step = outputs.next();
    } catch (err) {
      if (err instanceof Break && err.label === id) return;
      throw err;
    }
    if (step.done) return;
    yield step.value;
  }
}

function* evaluateBreak(node, _input, env) {
  throw new Break(env.getLabel(node.name));
}

defineSyntax('statement', 'label', parseLabel);
defineSyntax('prefix', 'break', parseBreak);
defineNode('Label', evaluateLabel);
defineNode('Break', evaluateBreak);
