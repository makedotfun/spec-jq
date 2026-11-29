// L48-convert: the builtins tostring, tojson, tonumber and toboolean.
//
// jq 1.8.2 (src/builtin.c at tag jq-1.8.2):
//   tostring   a string answers itself; anything else answers its compact JSON
//              text (core/dump.js `dump`), the same text `jq -c` prints.
//   tojson     the compact JSON text of the input, as a string — so a string
//              answers quoted and escaped, exactly as `dump` writes it.
//   tonumber   a number answers itself; a string is read as a number and must
//              be one whole number text — an optional sign, then digits with
//              an optional fraction, or a leading dot with digits, then an
//              optional exponent — or one of the words nan, inf, infinity in
//              any case, with an optional sign. Anything else raises
//              `<type> (<value>) cannot be parsed as a number`.
//   toboolean  a boolean answers itself; the strings "true" and "false" answer
//              their boolean, exactly and case-sensitively. Anything else raises
//              `<type> (<value>) cannot be parsed as a boolean`.
//
// A number here is a double (DESIGN.md "Waves 1 to 3"): tonumber reads the
// text into a double, so "1e400" is Infinity and "1.50" is 1.5 — the literal
// text jq 1.8.2 keeps for them is wave 4's (L84), and no wave-2 case looks
// at it.

import { dump } from '../core/dump.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';

/** A whole number text: an optional sign, then digits with an optional fraction, or a leading dot with digits, then an optional exponent; or nan, inf, infinity in any case. */
const NUMBER_TEXT = /^([+-]?)(nan|inf(?:inity)?|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/i;

function toStringValue(input) {
  return typeof input === 'string' ? input : dump(input);
}

function toJson(input) {
  return dump(input);
}

function toNumber(input) {
  if (typeof input === 'number') return input;
  if (typeof input !== 'string') throw typeError(input, 'cannot be parsed as a number');
  const match = NUMBER_TEXT.exec(input);
  if (match === null) throw typeError(input, 'cannot be parsed as a number');
  const word = match[2].toLowerCase();
  if (word === 'nan') return NaN;
  if (word === 'inf' || word === 'infinity') return match[1] === '-' ? -Infinity : Infinity;
  return Number(input);
}

function toBoolean(input) {
  if (typeof input === 'boolean') return input;
  if (input === 'true') return true;
  if (input === 'false') return false;
  throw typeError(input, 'cannot be parsed as a boolean');
}

defineBuiltin({ name: 'tostring', arity: 0, fn: toStringValue });
defineBuiltin({ name: 'tojson', arity: 0, fn: toJson });
defineBuiltin({ name: 'tonumber', arity: 0, fn: toNumber });
defineBuiltin({ name: 'toboolean', arity: 0, fn: toBoolean });
