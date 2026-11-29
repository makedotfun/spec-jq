// L80-debug: the builtins debug, debug(msgs) and stderr (DESIGN.md "Leaves"). jq() writes nothing anywhere — there is
// no console in the public API — so each of the three passes its input on unchanged and the program's outputs are the
// only effect a caller sees. debug(msgs) still evaluates msgs on the input, every output of it, for the effect that
// evaluation has: an error msgs raises is the program's error and stops it before the input is passed on
// (`debug(error("boom"))` fails with "boom"; checked against jq-1.8.2, which exits 5 there and prints nothing).
//
// debug and stderr differ only in what the binary writes to its stderr ("DEBUG: <value>" lines and the bare value);
// with nothing written, both are the identity. `debug(empty)` passes the input on too, because msgs yielding nothing
// raises nothing.

import { defineBuiltin } from '../core/registry.js';
import { evaluate } from '../core/eval.js';

// Runs every output of the argument for its effects alone, then hands the input on once.
function* debugMsg(input, args) {
  if (args.length === 1) {
    for (const ignored of evaluate(args[0].node, input, args[0].env)) void ignored;
  }
  yield input;
}

// stderr has no argument form: nothing is written, so the input is passed on.
function* identity(input) {
  yield input;
}

defineBuiltin({ name: 'debug', arity: 0, gen: identity });
defineBuiltin({ name: 'debug', arity: 1, gen: debugMsg });
defineBuiltin({ name: 'stderr', arity: 0, gen: identity });
