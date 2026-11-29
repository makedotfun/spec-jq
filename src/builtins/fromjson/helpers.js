// L49-fromjson helpers: the word, number and string pieces of jq's JSON text parser.
// The behaviour each encodes is jq 1.8.2's (DESIGN.md "Leaves", docs/leaves/L49-fromjson.md).

// A word the parser accepts as a number: an optional sign, a mantissa of digits with an optional point
// (either side may be empty, but not both), and an optional exponent of digits. What decNumber accepts.
export const DECIMAL_WORD = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
export const HEX4 = /^[0-9a-fA-F]{4}$/;

// The escapes a backslash names directly (the lexer's SIMPLE_ESCAPES, for JSON text).
export const SIMPLE_ESCAPES = new Map([
  ['"', '"'],
  ['\\', '\\'],
  ['/', '/'],
  ['b', '\b'],
  ['f', '\f'],
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
]);

// JSON's whitespace: space, tab, line feed, carriage return. Vertical tab and form feed are word characters.
export function isWhitespace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}

// A word character: anything but whitespace, a structural character, or the string quote.
export function isWordChar(ch) {
  return (
    !isWhitespace(ch) && ch !== '{' && ch !== '}' && ch !== '[' && ch !== ']' && ch !== ',' && ch !== ':' && ch !== '"'
  );
}

export function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

export function isLowSurrogate(code) {
  return code >= 0xdc00 && code <= 0xdfff;
}

// The double a number word names, or undefined when the word names no number. The words nan, inf and infinity
// are case-insensitive and take an optional sign; a decimal word is checked against DECIMAL_WORD and read by
// Number, which agrees with jq's parser on every word that check accepts.
export function numberOfWord(text) {
  const lower = text.toLowerCase();
  let sign = 1;
  let body = lower;
  if (body[0] === '+') body = body.slice(1);
  else if (body[0] === '-') {
    sign = -1;
    body = body.slice(1);
  }
  if (body === 'nan') return NaN;
  if (body === 'inf' || body === 'infinity') return sign * Infinity;
  if (!DECIMAL_WORD.test(text)) return undefined;
  return Number(text);
}

// How the "(while parsing '<input>')" suffix quotes the input: it does not quote it at all — the input is
// shown raw, wrapped in single quotes. (The backslashes and \t, \n, \u007f forms seen in jq's own output
// are that output's JSON encoding of the message, not the message's own escaping.)
export function displayInput(text) {
  return `'${text}'`;
}
