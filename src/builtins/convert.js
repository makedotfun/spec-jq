// L48-convert: the builtins tostring, tojson, tonumber and toboolean. Its row is in DESIGN.md "Leaves".
// tostring and tojson are dump's two faces; tonumber reads a number the way jq-1.8.2's strtod-based reader does
// (a sign, digits with an optional fraction, an optional exponent, or, case-insensitively, nan, inf or infinity),
// and toboolean reads exactly "true" or "false".

import { dump } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { describe } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';

/** jq's tostring: a string as it is, anything else as its JSON text. */
function toString(input) {
  return typeof input === 'string' ? input : dump(input);
}

/** jq's tojson: the JSON text of anything, strings quoted. */
function toJson(input) {
  return dump(input);
}

// A number's text as tonumber accepts it: no leading or trailing space, but a sign, a leading dot, a trailing
// dot and an exponent are all allowed (" 4" and "5 " are refused, "+5.43" and ".89" are read).
const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** jq's tonumber: a number as it is, a string read as a number, anything else an error. */
function toNumber(input) {
  if (typeof input === 'number') return input;
  if (typeof input === 'string') {
    if (/^[+-]?nan$/i.test(input)) return NaN;
    if (/^[+-]?(?:inf|infinity)$/i.test(input)) return input.startsWith('-') ? -Infinity : Infinity;
    if (NUMBER_TEXT.test(input)) return Number(input);
  }
  throw new JqError(`${describe(input)} cannot be parsed as a number`);
}

/** jq's toboolean: a boolean as it is, "true" and "false" read as booleans, anything else an error. */
function toBoolean(input) {
  if (typeof input === 'boolean') return input;
  if (input === 'true') return true;
  if (input === 'false') return false;
  throw new JqError(`${describe(input)} cannot be parsed as a boolean`);
}

defineBuiltin({ name: 'tostring', arity: 0, fn: toString });
defineBuiltin({ name: 'tojson', arity: 0, fn: toJson });
defineBuiltin({ name: 'tonumber', arity: 0, fn: toNumber });
defineBuiltin({ name: 'toboolean', arity: 0, fn: toBoolean });
