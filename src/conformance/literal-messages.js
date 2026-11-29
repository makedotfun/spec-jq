// L85-literal-messages: the runtime type/zero-divisor messages of `+`, `-`, `*`, `/`, `%` and the key in
// `.[e]`'s "Cannot index" message quote a literal operand or key by its decNumber text.

import { dumpTrunc } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { carried, evaluate } from '../core/eval.js';
import { carryInput, holdsLiterals, isLiteral, plain } from '../core/literal.js';
import { describe, typeError2 } from '../core/messages.js';
import { operatorOf, refine } from '../core/registry.js';
import { isObject, typeOf } from '../core/value.js';
import { indexIdentityString, indexValue } from '../eval/access.js';

const ARITH_OPS = new Set(['+', '-', '*', '/', '%']);

function applyArithOp(opFn, left, right) {
  const plainLeft = plain(left);
  const plainRight = plain(right);
  try {
    return opFn(plainLeft, plainRight);
  } catch (err) {
    if (err instanceof JqError && typeof err.value === 'string') {
      const plainPrefix = `${describe(plainLeft)} and ${describe(plainRight)} `;
      if (err.value.startsWith(plainPrefix)) {
        throw typeError2(left, right, err.value.slice(plainPrefix.length));
      }
    }
    throw err;
  }
}

carryInput('Binary');
refine('node', 'Binary', (prev) => function* evalArithBinary(node, input, env) {
  if (!ARITH_OPS.has(node.op)) {
    yield* prev(node, input, env);
    return;
  }
  const opFn = operatorOf(node.op);
  const leftNode = carried(node.left);
  const rightNode = carried(node.right);
  for (const right of evaluate(rightNode, input, env)) {
    for (const left of evaluate(leftNode, input, env)) {
      yield applyArithOp(opFn, left, right);
    }
  }
});

function* indexWithLiteralKey(node, input, env, key) {
  const plainKey = plain(key);
  const targetNode = carried(node.target);
  const plainTarget = Array.isArray(plainKey) || isObject(plainKey);
  for (const value of evaluate(targetNode, input, env)) {
    try {
      yield indexValue(plainTarget ? plain(value) : value, plainKey);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      if (err instanceof JqError && typeof err.value === 'string' && err.value.startsWith('Cannot index ')) {
        throw new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
      }
      throw err;
    }
  }
}

carryInput('Index');
refine('node', 'Index', (prev) => function* evalMessageIndex(node, input, env) {
  // Fast path for `.name` / `."name"`: the key is a literal string (never a LiteralNumber, never
  // a container holding literals), so the general path below would evaluate the key to this
  // same string, rebuild the node with that key, and index the input with it. Do that directly.
  // indexValue builds the "Cannot index" message from the plain string key, which is exactly
  // the message this layer exists to preserve, and the optional form drops it the same way.
  if (node.target.kind === 'Identity' && node.key.kind === 'Literal' && typeof node.key.value === 'string') {
    yield* indexIdentityString(node, input);
    return;
  }
  const keyNode = carried(node.key);
  for (const key of evaluate(keyNode, input, env)) {
    if (!isLiteral(key) && !holdsLiterals(key)) {
      yield* prev({ ...node, key: { kind: 'Literal', value: key } }, input, env);
    } else {
      yield* indexWithLiteralKey(node, input, env, key);
    }
  }
});
