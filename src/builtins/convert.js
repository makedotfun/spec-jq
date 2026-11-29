// L48-convert: the builtins tostring, tojson, tonumber and toboolean. Its row is in DESIGN.md "Leaves". The
// leaf's pull request replaces the seed's stub whole: the four builtins in the `fn` form (a value in, a value
// out), as the other value builtins (L18, L19) register.
//
// tostring and tojson are core's one dump (src/core/dump.js): tojson answers it for every value, tostring
// answers the input itself when it is a string and the dump otherwise — jq's own definitions.
//
// tonumber of a number is the number itself. tonumber of a string reads the whole string as jq-1.8.2 reads a
// number literal (jv_number_with_literal over decNumber): an optional sign, then a special (inf, infinity,
// nan, snan — case-insensitive) or a decimal (digits with an optional fraction and exponent, or a fraction
// with no integer part). No whitespace anywhere and nothing after the number; anything else, and any input
// that is neither a number nor a string, is jq's one message for the leaf: "<type> (<value>) cannot be parsed
// as a number", worded by core's typeError. The double a text makes is Number()'s: the case records compare a
// bare number as JSON.parse reads jq's literal text (tools/canon.mjs), which is the directly rounded double;
// the literal's own 17-digit-rounded double (DESIGN.md "What jq-1.8.2 does with a literal") is a wave-4
// refinement of this builtin (L84-literal-parse), not a wave-2 one.
//
// toboolean: a boolean is itself, the strings "true" and "false" are the booleans they name, and everything
// else is "<type> (<value>) cannot be parsed as a boolean".

import { dump } from '../core/dump.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';

/** The whole of a string jq-1.8.2's tonumber accepts as a number: decNumber's numeric-string grammar. */
const NUMBER_TEXT = /^[+-]?(?:inf(?:inity)?|s?nan|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/i;

/** The double of a string NUMBER_TEXT accepted: a special's value, or Number()'s nearest double. */
function parseNumberText(text) {
  const body = text.replace(/^[+-]/, '').toLowerCase();
  if (body.startsWith('inf')) return text.startsWith('-') ? -Infinity : Infinity;
  if (body === 'nan' || body === 'snan') return NaN;
  return Number(text);
}

function tostring(input) {
  return typeof input === 'string' ? input : dump(input);
}

function tojson(input) {
  return dump(input);
}

function tonumber(input) {
  if (typeOf(input) === 'number') return input;
  if (typeof input === 'string' && NUMBER_TEXT.test(input)) return parseNumberText(input);
  throw typeError(input, 'cannot be parsed as a number');
}

function toboolean(input) {
  if (typeof input === 'boolean') return input;
  if (input === 'true') return true;
  if (input === 'false') return false;
  throw typeError(input, 'cannot be parsed as a boolean');
}

defineBuiltin({ name: 'tostring', arity: 0, fn: tostring });
defineBuiltin({ name: 'tojson', arity: 0, fn: tojson });
defineBuiltin({ name: 'tonumber', arity: 0, fn: tonumber });
defineBuiltin({ name: 'toboolean', arity: 0, fn: toboolean });
