// L80-debug: the builtins debug, debug(msgs) and stderr. Its row is in DESIGN.md "Leaves": "the input passed
// on, nothing written". This engine's jq() writes nothing anywhere — a run has no debug stream and no stderr
// to write to — so each builtin passes its input on unchanged, which is exactly what jq-1.8.2 hands on (jq
// writes the message, then passes the input on). debug(msgs) still runs msgs on the input, for what running
// it does: every output of msgs is read and discarded, and an error msgs raises is the program's, raised
// before the input passes on. All three are path expressions in jq whose one output is the input itself, so
// path mode's identity rule covers them and no paths form is needed (DESIGN.md "Builtins").

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';

// Runs `outputs` to its end, discarding what it gives; an error it raises on the way is the caller's.
function drain(outputs) {
  const it = outputs[Symbol.iterator]();
  while (!it.next().done) {
    // Each output is read so the filter runs in full, then dropped.
  }
}

function* passThrough(input) {
  yield input;
}

function* debugMsgs(input, [msgs]) {
  drain(evaluate(msgs.node, input, msgs.env));
  yield input;
}

defineBuiltin({ name: 'debug', arity: 0, gen: passThrough });
defineBuiltin({ name: 'debug', arity: 1, gen: debugMsgs });
defineBuiltin({ name: 'stderr', arity: 0, gen: passThrough });
