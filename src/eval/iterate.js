// L07-iterate: iteration, `.[]` over arrays and objects. Its row is in DESIGN.md "Leaves".

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { isObject } from '../core/value.js';

// The `[]` postfix: both brackets are already consumed; one `?` straight after it makes the step optional, dropping
// only the error the iteration itself raises.
function parseIterate(p, left) {
  const optional = p.accept('?') !== null;
  const node = { kind: 'Iterate', target: left };
  if (optional) node.optional = true;
  return node;
}

// entriesOf(value): the [key, value] pairs `.[]` walks, in order (an array's keys are its indices); jq's error for a
// value that cannot be iterated.
export function entriesOf(value) {
  if (Array.isArray(value)) return value.map((item, index) => [index, item]);
  if (isObject(value)) return Object.keys(value).map((key) => [key, value[key]]);
  throw new JqError(`Cannot iterate over ${describe(value)}`);
}

function* evaluateIterate(node, input, env) {
  for (const target of evaluate(node.target, input, env)) {
    let entries;
    try {
      entries = entriesOf(target);
    } catch (err) {
      if (node.optional && err instanceof JqError) continue;
      throw err;
    }
    for (const [, value] of entries) yield value;
  }
}

defineSyntax('postfix', '[]', parseIterate);
defineNode('Iterate', evaluateIterate);
