// L84-literal-parse: `tonumber` and `fromjson` make literals of the numbers they read (DESIGN.md "Leaves" and "The
// other wave-4 leaves"): `"1.000" | tonumber | tojson` is "1.000", `"[1e3]" | fromjson | tojson` is "[1E+3]", and
// `tonumber` of a literal gives it back as it is. A number read from text is a literal of that text's decimal, its
// double the one L48 or L49 reads (the same 17 digits, half to even, so `1E+1000` is a literal whose double is
// infinite); nan, Infinity and the other words decNumber reads stay doubles. What either
// accepts, and the messages either raises, stay L48's and L49's, a literal in the input quoted by its text.

import { JqError } from '../core/errors.js';
import { LiteralNumber, holdsLiterals, isLiteral, noteContainer, plain } from '../core/literal.js';
import { describe } from '../core/messages.js';
import { refine } from '../core/registry.js';
import { parseJson, readNumber } from '../builtins/fromjson.js';
import { decimalText, parseDecimal } from './literal-text.js';

// A finite decimal as decNumberFromString reads one: a sign, digits with an optional point, an optional exponent.
const DECIMAL = /^([+-]?)((?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)$/;

/** The literal of the numeric text `text` whose double is `value`, or `value` when the text is no finite decimal. */
export function literalOfText(text, value) {
  const match = DECIMAL.exec(text);
  if (match === null || typeof value !== 'number' || Number.isNaN(value)) return value;
  const decimal = parseDecimal(match[2]);
  return new LiteralNumber(value, decimalText({ ...decimal, sign: match[1] === '-' ? -1 : 1 }));
}

// A message L48 or L49 raised about a value it was handed plain, quoting the value as it is instead.
function quoted(err, input) {
  if (!(err instanceof JqError) || typeof err.value !== 'string' || !(isLiteral(input) || holdsLiterals(input))) return err;
  const plainText = describe(plain(input));
  return err.value.startsWith(plainText) ? new JqError(describe(input) + err.value.slice(plainText.length)) : err;
}

function withQuote(fn, input) {
  try {
    return fn(input);
  } catch (err) {
    throw quoted(err, input);
  }
}

// Every array and object the parse built, marked from its leaves up where it holds a literal. Iterative: a parse
// may nest 10000 deep (L49's depth limit), far past what a recursive walk's stack holds.
function markParsed(value) {
  if (value === null || typeof value !== 'object' || isLiteral(value)) return value;
  const order = [value];
  for (let i = 0; i < order.length; i += 1) {
    const current = order[i];
    for (const member of Array.isArray(current) ? current : Object.values(current)) {
      if (member !== null && typeof member === 'object' && !isLiteral(member)) order.push(member);
    }
  }
  for (let i = order.length - 1; i >= 0; i -= 1) noteContainer(order[i]);
  return value;
}

function readLiteral(text) {
  const value = readNumber(text);
  return value === undefined ? undefined : literalOfText(text, value);
}

refine('builtin', 'tonumber/0', (entry) => ({
  ...entry,
  fn: (input) => {
    if (isLiteral(input)) return input;
    const value = withQuote(entry.fn, input);
    return typeof input === 'string' ? literalOfText(input, value) : value;
  },
}));

refine('builtin', 'fromjson/0', (entry) => ({
  ...entry,
  fn: (input) => (typeof input === 'string' ? markParsed(parseJson(input, readLiteral)) : withQuote(entry.fn, input)),
}));
