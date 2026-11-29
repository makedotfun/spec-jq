// L07-iterate: iteration, `.[]` and `.[]?` over arrays and objects (DESIGN.md "Leaves"). The term runs first, and
// each of its outputs is walked in turn. An optional `.[]?` drops only its own error, the one the iteration raises:
// an error of the term before it still propagates.

import { evaluate } from '../core/eval.js';
import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { isObject, typeOf } from '../core/value.js';

function iterateError(value) {
  return new JqError(`Cannot iterate over ${typeOf(value)} (${dumpTrunc(value)})`);
}

function iterable(value) {
  return Array.isArray(value) || isObject(value);
}

/** The [key, value] pairs `.[]` walks, in order (an array's keys are its indices); jq's error otherwise. */
export function entriesOf(value) {
  if (Array.isArray(value)) return value.map((v, i) => [i, v]);
  if (isObject(value)) return Object.keys(value).map((k) => [k, value[k]]);
  throw iterateError(value);
}

defineSyntax('postfix', '[]', (p, left) => {
  const node = { kind: 'Iterate', target: left };
  if (p.accept('?')) node.optional = true;
  return node;
});

defineNode('Iterate', function* iterate(node, input, env) {
  for (const value of evaluate(node.target, input, env)) {
    if (node.optional && !iterable(value)) continue;
    if (Array.isArray(value)) yield* value;
    // Value-only iteration over an object needs no [key, value] pairs: walk the values
    // directly instead of building the pair array entriesOf would allocate just to drop
    // every key. entriesOf itself stays for the callers that do need the keys.
    else if (isObject(value)) yield* Object.values(value);
    else throw iterateError(value);
  }
});
