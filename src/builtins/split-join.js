// L54-split-join: the builtins split(s) and join(s) (DESIGN.md "Leaves"). split is jq's plain string split: the
// separator is a literal string, never a pattern (the regex splits are L72-split-regex's split/2 and splits).
// join walks its input as `.[]` does and folds the values together with the separator between them, each value
// written as jq writes it and the separator added as jq's `+` adds it.

import { formatNumber } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';
import { entriesOf } from '../eval/iterate.js';

/** The one message jq raises when split's input or separator is not a string (jq-1.8.2 src/builtin.c f_split). */
const SPLIT_TYPE_ERROR = 'split input and separator must be strings';

function split(input, sep) {
  if (typeOf(input) !== 'string' || typeOf(sep) !== 'string') throw new JqError(SPLIT_TYPE_ERROR);
  if (input === '') return [];
  // An empty separator splits into characters, one a code point (jq walks the string by code point, so an
  // astral character stays whole); JS's split('') would cut it into its UTF-16 halves.
  if (sep === '') return [...input];
  return input.split(sep);
}

/** jq's `text + value` for a string `text`: a string joins, null leaves the string, the rest cannot be added. */
function addToText(text, value) {
  if (typeof value === 'string') return text + value;
  if (value === null) return text;
  throw typeError2(text, value, 'cannot be added');
}

/** How join writes one element: a string as it is, a number or boolean as jq writes it, null as nothing. */
function elementText(value) {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
      return formatNumber(value);
    case 'boolean':
      return value ? 'true' : 'false';
    default:
      // null joins as the empty string; an array or an object is returned as it is, so addToText raises
      // jq's cannot-be-added error on it, naming the text accumulated so far (separator included).
      return value === null ? '' : value;
  }
}

function join(input, sep) {
  let text = '';
  let first = true;
  for (const [, element] of entriesOf(input)) {
    if (!first) text = addToText(text, sep);
    first = false;
    text = addToText(text, elementText(element));
  }
  return text;
}

defineBuiltin({ name: 'split', arity: 1, fn: split });
defineBuiltin({ name: 'join', arity: 1, fn: join });
