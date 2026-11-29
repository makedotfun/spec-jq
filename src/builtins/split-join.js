// L54-split-join: the builtins split(s) on a plain string separator and join(s). Its row is in DESIGN.md "Leaves".
// split is jq's own C builtin; join is jq's own definition in src/builtin.jq at tag jq-1.8.2, so this file follows
// that definition, not a guess at it.

import { dump } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';
import { add } from '../eval/additive.js';
import { entriesOf } from '../eval/iterate.js';

// jq's split: the pieces of the input between non-overlapping occurrences of the separator, in code points, or []
// where the input is empty. An empty separator splits into the input's code points.
function split(input, separator) {
  if (typeOf(input) !== 'string' || typeOf(separator) !== 'string') {
    throw new JqError('split input and separator must be strings');
  }
  if (input.length === 0) return [];
  const haystack = Array.from(input);
  const pattern = Array.from(separator);
  if (pattern.length === 0) return haystack;
  const pieces = [];
  let start = 0;
  for (let i = 0; i + pattern.length <= haystack.length; i += 1) {
    let at = true;
    for (let j = 0; j < pattern.length; j += 1) {
      if (haystack[i + j] !== pattern[j]) {
        at = false;
        break;
      }
    }
    if (at) {
      pieces.push(haystack.slice(start, i).join(''));
      start = i + pattern.length;
      i = start - 1;
    }
  }
  pieces.push(haystack.slice(start).join(''));
  return pieces;
}

// jq's join (src/builtin.jq): reduce .[] as $i (null; (if .==null then "" else .+$x end) + ($i | if
// type=="boolean" or type=="number" then tostring else .//"" end)) // "". The input is iterated as .[] is, so an
// object joins its values and anything else raises "Cannot iterate over ...".
function join(input, separator) {
  let acc = null;
  for (const [, item] of entriesOf(input)) {
    const head = acc === null ? '' : add(acc, separator);
    const tail = typeOf(item) === 'boolean' || typeOf(item) === 'number' ? dump(item) : (item === null ? '' : item);
    acc = add(head, tail);
  }
  return acc === null ? '' : acc;
}

defineBuiltin({ name: 'split', arity: 1, fn: split });
defineBuiltin({ name: 'join', arity: 1, fn: join });
