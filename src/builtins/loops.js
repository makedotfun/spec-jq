// L37-loops: while(cond; update), until(cond; next) and repeat(f), jq's recursive definitions run on an explicit
// stack so a long chain cannot overflow the call stack. Its row is in DESIGN.md "Leaves".

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { truthy } from '../core/value.js';

const iterOf = (arg, input) => evaluate(arg.node, input, arg.env)[Symbol.iterator]();

// while: if cond then ., (update | while) else empty end — for each cond output in turn.
function* whileLoop(input, cond, update) {
  const stack = [{ value: input, condIter: iterOf(cond, input), updIter: null }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.updIter !== null) {
      const step = frame.updIter.next();
      if (step.done) {
        frame.updIter = null;
        continue;
      }
      stack.push({ value: step.value, condIter: iterOf(cond, step.value), updIter: null });
      continue;
    }
    const step = frame.condIter.next();
    if (step.done) {
      stack.pop();
      continue;
    }
    if (!truthy(step.value)) continue;
    yield frame.value;
    frame.updIter = iterOf(update, frame.value);
  }
}

// until: if cond then . else (next | until) end — for each cond output in turn.
function* untilLoop(input, cond, next) {
  const stack = [{ value: input, condIter: iterOf(cond, input), nextIter: null }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.nextIter !== null) {
      const step = frame.nextIter.next();
      if (step.done) {
        frame.nextIter = null;
        continue;
      }
      stack.push({ value: step.value, condIter: iterOf(cond, step.value), nextIter: null });
      continue;
    }
    const step = frame.condIter.next();
    if (step.done) {
      stack.pop();
      continue;
    }
    if (truthy(step.value)) {
      yield frame.value;
      continue;
    }
    frame.nextIter = iterOf(next, frame.value);
  }
}

function* repeatLoop(input, f) {
  for (;;) yield* evaluate(f.node, input, f.env);
}

defineBuiltin({ name: 'while', arity: 2, gen: (input, [cond, update]) => whileLoop(input, cond, update) });
defineBuiltin({ name: 'until', arity: 2, gen: (input, [cond, next]) => untilLoop(input, cond, next) });
defineBuiltin({ name: 'repeat', arity: 1, gen: (input, [f]) => repeatLoop(input, f) });
