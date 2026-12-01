// jq's JSON text of a value, the one implementation every leaf shares (DESIGN.md "Errors" and "Text of values"):
// what `jq -c` prints, `tojson` and `tostring` answer, string interpolation writes, and every error message quotes.
//
//   numbers   jq-1.8.2's jvp_dtoa_fmt: the shortest digits that read back to the same double, written plain while
//             the decimal point sits at most 15 places past the last digit and no more than 3 zeros after it, else as
//             d.ddde+XX with at least two exponent digits (1e+17, 1e-05); NaN as null; the infinities as the largest
//             double; -0 as -0
//   strings   jvp_dump_string: `"` and `\` escaped, \b \t \n \f \r by name, every other control character and DEL as
//             \u00XX (lower-case hex), everything else as it is
//   arrays, objects   no spaces; object keys in the object's own order
//   literals  (wave 4, once L81 turns them on: core/literal.js) a LiteralNumber writes its own text, the decNumber
//             text jq-1.8.2 keeps for a literal, never formatNumber's
//
// dumpTrunc is jv_dump_string_trunc, which error messages use: at most `size` - 1 bytes of UTF-8, cut short with
// "..." and the closing bracket or quote.

import { LiteralNumber } from './literal.js';

/** How jq writes an infinite number: the largest double. */
export const DBL_MAX_TEXT = '1.7976931348623157e+308';
/** The buffer size jq-1.8.2 gives every value it quotes in an error message. */
export const ERROR_TRUNC = 30;

function placeDigits(digits, point) {
  if (point <= -4 || point > digits.length + 15) {
    const exponent = point - 1;
    const mantissa = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    const size = Math.abs(exponent);
    return `${mantissa}e${exponent < 0 ? '-' : '+'}${size < 10 ? '0' : ''}${size}`;
  }
  if (point <= 0) return `0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return digits + '0'.repeat(point - digits.length);
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** jq's text of the double `x`. */
export function formatNumber(x) {
  if (Number.isNaN(x)) return 'null';
  if (x === Infinity) return DBL_MAX_TEXT;
  if (x === -Infinity) return `-${DBL_MAX_TEXT}`;
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const [mantissa, exponent] = Math.abs(x).toExponential().split('e');
  const text = placeDigits(mantissa.replace('.', ''), Number(exponent) + 1);
  return x < 0 ? `-${text}` : text;
}

const NAMED_ESCAPES = { 8: '\\b', 9: '\\t', 10: '\\n', 12: '\\f', 13: '\\r' };

/** jq's JSON text of the string `text`, quotes included. */
export function formatString(text) {
  let out = '"';
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c === 0x22 || c === 0x5c) out += `\\${ch}`;
    else if (c >= 0x20 && c !== 0x7f) out += ch;
    else out += NAMED_ESCAPES[c] ?? `\\u${c.toString(16).padStart(4, '0')}`;
  }
  return `${out}"`;
}

/** jq's compact JSON text of `value` (jq -c). Iterative: a value may nest 10000 deep (L49's depth limit), far past what a recursive walk's stack holds. */
export function dump(value) {
  const parts = [];
  const stack = [{ v: value }];
  while (stack.length > 0) {
    const frame = stack.pop();
    if (frame.text !== undefined) {
      parts.push(frame.text);
      continue;
    }
    const current = frame.v;
    if (current === null) {
      parts.push('null');
      continue;
    }
    switch (typeof current) {
      case 'boolean':
        parts.push(current ? 'true' : 'false');
        continue;
      case 'number':
        parts.push(formatNumber(current));
        continue;
      case 'string':
        parts.push(formatString(current));
        continue;
      default:
        break;
    }
    if (current instanceof LiteralNumber) {
      parts.push(current.text);
      continue;
    }
    if (Array.isArray(current)) {
      stack.push({ text: ']' });
      for (let i = current.length - 1; i >= 0; i -= 1) {
        stack.push({ v: current[i] });
        if (i > 0) stack.push({ text: ',' });
      }
      parts.push('[');
      continue;
    }
    const keys = Object.keys(current);
    stack.push({ text: '}' });
    for (let i = keys.length - 1; i >= 0; i -= 1) {
      stack.push({ v: current[keys[i]] });
      stack.push({ text: `${formatString(keys[i])}:` });
      if (i > 0) stack.push({ text: ',' });
    }
    parts.push('{');
  }
  return parts.join('');
}

/** The number of bytes `ch`, one code point, takes in UTF-8. */
function utf8Size(ch) {
  const c = ch.codePointAt(0);
  if (c < 0x80) return 1;
  if (c < 0x800) return 2;
  return c < 0x10000 ? 3 : 4;
}

/** The length of `text` in UTF-8 bytes, which is how jq measures a string's size. */
export function utf8Length(text) {
  let n = 0;
  for (const ch of text) n += utf8Size(ch);
  return n;
}

/** The longest prefix of `text` of at most `bytes` UTF-8 bytes that ends on a whole code point. */
function utf8Prefix(text, bytes) {
  let n = 0;
  let out = '';
  for (const ch of text) {
    n += utf8Size(ch);
    if (n > bytes) break;
    out += ch;
  }
  return out;
}

/** The first `count` code points of `text`. */
function codePointPrefix(text, count) {
  return Array.from(text).slice(0, count).join('');
}

const CLOSERS = { '"': '"', '[': ']', '{': '}' };

/** jv_dump_string_trunc(value, size): `value`'s text as an error message quotes it. */
export function dumpTrunc(value, size = ERROR_TRUNC) {
  const shown = typeof value === 'string' && utf8Length(value) > size ? codePointPrefix(value, size) : value;
  const text = dump(shown);
  if (utf8Length(text) <= size - 1) return text;
  const closer = CLOSERS[text[0]] ?? '';
  return `${utf8Prefix(text, size - (closer ? 5 : 4))}...${closer}`;
}
