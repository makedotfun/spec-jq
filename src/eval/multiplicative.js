// L10-multiplicative: `*`, `/` and `%`, with string repetition, string division, object deep merge and jq's integer
// modulo (DESIGN.md "Leaves").

import { JqError } from '../core/errors.js';
import { typeError2 } from '../core/messages.js';
import { defineOperator } from '../core/registry.js';
import { hasKey, isObject, newObject } from '../core/value.js';

// The largest repeat jq builds: a result of INT_MAX - sizeof(jvp_string) / 2 bytes or more is refused, with
// sizeof(jvp_string) = 16 in jq 1.8.2's src/jv.c.
const REPEAT_LIMIT = 2147483647 - 8;

// utf8Bytes(text): the length of text's UTF-8 encoding in bytes, counted per code point.
function utf8Bytes(text) {
  let bytes = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return bytes;
}

// jq's string repetition (binop_multiply into jv_string_repeat): a negative or NaN count gives null, the count
// is clamped to INT_MAX and truncated toward zero, and a result at the limit is the error
// `Repeat string result too long`. The empty string stays empty however large the count.
function repeatString(text, count) {
  if (Number.isNaN(count) || count < 0) return null;
  const times = count > 2147483647 ? 2147483647 : Math.trunc(count);
  if (text === '' || times === 0) return '';
  if (utf8Bytes(text) * times >= REPEAT_LIMIT) throw new JqError('Repeat string result too long');
  return text.repeat(times);
}

// jq's string division (jv_string_split), scanned the way the C loop scans: an empty separator splits the text
// into its code points, an empty text splits to an empty array, and a separator that ends the text leaves a
// trailing empty piece.
function splitString(text, sep) {
  if (sep === '') return [...text];
  if (text === '') return [];
  const parts = [];
  let at = 0;
  for (;;) {
    const hit = text.indexOf(sep, at);
    if (hit === -1) break;
    parts.push(text.slice(at, hit));
    at = hit + sep.length;
    if (at === text.length) {
      parts.push('');
      return parts;
    }
  }
  parts.push(text.slice(at));
  return parts;
}

// jq's recursive object merge (jv_object_merge_recursive): the right object's keys win, except that two
// objects under one key merge by the same rule. Neither input is changed.
function mergeDeep(a, b) {
  const out = newObject();
  for (const k of Object.keys(a)) out[k] = a[k];
  for (const k of Object.keys(b)) {
    out[k] = hasKey(out, k) && isObject(out[k]) && isObject(b[k]) ? mergeDeep(out[k], b[k]) : b[k];
  }
  return out;
}

/** multiply(a, b): jq's `a * b`. */
export function multiply(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a * b;
  if (typeof a === 'string' && typeof b === 'number') return repeatString(a, b);
  if (typeof a === 'number' && typeof b === 'string') return repeatString(b, a);
  if (isObject(a) && isObject(b)) return mergeDeep(a, b);
  throw typeError2(a, b, 'cannot be multiplied');
}

/** divide(a, b): jq's `a / b`. */
export function divide(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (b === 0) throw typeError2(a, b, 'cannot be divided because the divisor is zero');
    return a / b;
  }
  if (typeof a === 'string' && typeof b === 'string') return splitString(a, b);
  throw typeError2(a, b, 'cannot be divided');
}

/** modulo(a, b): jq's `a % b`, the C remainder of the two values truncated toward zero to integers. */
export function modulo(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
    const divisor = Math.trunc(b);
    if (divisor === 0) throw typeError2(a, b, 'cannot be divided (remainder) because the divisor is zero');
    if (divisor === -1) return 0;
    const rest = Math.trunc(a) % divisor;
    return rest === 0 ? 0 : rest;
  }
  throw typeError2(a, b, 'cannot be divided (remainder)');
}

defineOperator('*', multiply);
defineOperator('/', divide);
defineOperator('%', modulo);
