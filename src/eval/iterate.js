// L07-iterate: iteration, `.[]` over arrays and objects. Its row is in DESIGN.md "Leaves": postfix `[]` and the
// Iterate node, and the entriesOf(value) export the leaves below it walk.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { isObject } from '../core/value.js';

// jq's error for a value `.[]` cannot walk, as `try .[] catch .` sees it: "Cannot iterate over <type> (<value>)".
function cannotIterate(value) {
  return new JqError(`Cannot iterate over ${describe(value)}`);
}

/**
 * entriesOf(value): the [key, value] pairs `.[]` walks, in order: an array's keys are its indices, an object's its
 * keys in order. A value that cannot be iterated raises jq's error. L17-reduce and L26-paths walk these pairs.
 */
export function* entriesOf(value) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) yield [i, value[i]];
    return;
  }
  if (isObject(value)) {
    for (const key of Object.keys(value)) yield [key, value[key]];
    return;
  }
  throw cannotIterate(value);
}

// The `[]` postfix: `.[]` is an Iterate node on the term before it, `.[]?` the same node with `optional: true`.
// The `?` straight after the brackets belongs to this suffix (DESIGN.md "The parser"), so it is read here, not by
// the Try postfix, which only ever sees a `?` after any other term or a second one.
function parseIterate(p, left) {
  const node = { kind: 'Iterate', target: left };
  if (p.accept('?') !== null) node.optional = true;
  return node;
}

// The Iterate node: each output of its target, walked in order. An optional step drops only its own error — the one
// the iteration itself raises — so an error of the target still propagates: the target is evaluated outside the try.
function* evaluateIterate(node, input, env) {
  for (const target of evaluate(node.target, input, env)) {
    if (node.optional === true) {
      try {
        for (const [, value] of entriesOf(target)) yield value;
      } catch (error) {
        if (error instanceof JqError) continue;
        throw error;
      }
    } else {
      for (const [, value] of entriesOf(target)) yield value;
    }
  }
}

defineSyntax('postfix', '[]', parseIterate);
defineNode('Iterate', evaluateIterate);
