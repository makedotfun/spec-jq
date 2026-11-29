// L10-multiplicative: `*`, `/` and `%`, with string repetition, string division, object deep merge and jq's
// integer modulo. Its row is in DESIGN.md "Leaves". The value rules are jq-1.8.2's binop_multiply, binop_divide
// and binop_mod (src/builtin.c) and jv_string_repeat, jv_string_split and jvp_object_merge_recursive (src/jv.c),
// ported from jq (MIT licence): a number times a number; a string times a number repeats it, a negative or NaN
// count giving null and a result of INT_MAX - 8 bytes or more the "Repeat string result too long" error; two
// objects merge key by key, recursing where both sides hold objects, to a depth of 10000; a number divided by a
// number, a zero divisor the "cannot be divided because the divisor is zero" error; a string divided by a string
// splits it, an empty separator into code points and an empty string into no parts; `%` truncates both sides
// toward zero to intmax, a zero divisor the "(remainder)" error; anything else the type_error2 of the operator.

import { JqError } from '../core/errors.js';
import { utf8Length } from '../core/dump.js';
import { typeError2 } from '../core/messages.js';
import { defineOperator } from '../core/registry.js';
import { hasKey, isObject, newObject, typeOf } from '../core/value.js';

/** jq's INT_MAX: a repeat count past it is clamped to it, a repeat result near it is too long. */
const INT_MAX = 2147483647;
/** jq's jvp_string is 16 bytes, so a repeated string may hold at most INT_MAX - 8 bytes. */
const REPEAT_MAX_BYTES = INT_MAX - 8;
/** jq's MAX_OBJECT_MERGE_DEPTH: a merge deeper than this is an error. */
const MERGE_MAX_DEPTH = 10000;
/** 2^63, the bound jq's dtoi clamps a double to. */
const TWO_POW_63 = 9223372036854775808;
const INTMAX_MIN = -(2n ** 63n);
const INTMAX_MAX = 2n ** 63n - 1n;

// jq-1.8.2's dtoi (src/builtin.c): a double clamped to intmax, truncating toward zero, except that 2^63 itself
// reads as INTMAX_MAX, the `<=` of the second arm.
function dtoi(n) {
  if (n < -TWO_POW_63) return INTMAX_MIN;
  if (-n <= -TWO_POW_63) return INTMAX_MAX;
  return BigInt(Math.trunc(n));
}

// jq-1.8.2's jv_string_repeat (src/jv.c), through binop_multiply's count: a negative or NaN count is null, a
// count past INT_MAX is INT_MAX, a result of REPEAT_MAX_BYTES bytes or more is too long.
function repeatString(str, count) {
  if (count < 0 || Number.isNaN(count)) return null;
  const n = count > INT_MAX ? INT_MAX : Math.trunc(count);
  const resultBytes = utf8Length(str) * n;
  if (resultBytes >= REPEAT_MAX_BYTES) throw new JqError('Repeat string result too long');
  return str.repeat(n);
}

// jq-1.8.2's jv_string_split (src/jv.c): an empty separator splits into code points; otherwise each separator
// found cuts the string, a separator at the very end adding a final empty part, and an empty string no parts.
function splitString(text, sep) {
  if (sep === '') return Array.from(text);
  const parts = [];
  let start = 0;
  while (start < text.length) {
    const found = text.indexOf(sep, start);
    const end = found === -1 ? text.length : found;
    parts.push(text.slice(start, end));
    if (found !== -1 && found + sep.length === text.length) parts.push('');
    if (found === -1) break;
    start = found + sep.length;
  }
  return parts;
}

// jq-1.8.2's jvp_object_merge_recursive (src/jv.c): each key of `b` joins `a`, recursing where both sides hold
// objects, a key `b` alone holds replacing what `a` holds, arrays included. Iterative, so a merge 10000 deep
// still answers; deeper than that is "Object merge too deep". Nothing is changed in place: every object the
// merge writes into is a fresh one.
function mergeObjects(a, b) {
  const out = newObject();
  for (const key of Object.keys(a)) out[key] = a[key];
  const pending = [[out, b, 0]];
  while (pending.length > 0) {
    const [target, source, depth] = pending.pop();
    for (const key of Object.keys(source)) {
      const value = source[key];
      if (hasKey(target, key) && isObject(target[key]) && isObject(value)) {
        if (depth + 1 > MERGE_MAX_DEPTH) throw new JqError('Object merge too deep');
        const child = newObject();
        for (const inner of Object.keys(target[key])) child[inner] = target[key][inner];
        target[key] = child;
        pending.push([child, value, depth + 1]);
      } else {
        target[key] = value;
      }
    }
  }
  return out;
}

/** jq's a * b. */
export function multiply(a, b) {
  if (typeOf(a) === 'number' && typeOf(b) === 'number') return a * b;
  if (typeOf(a) === 'string' && typeOf(b) === 'number') return repeatString(a, b);
  if (typeOf(a) === 'number' && typeOf(b) === 'string') return repeatString(b, a);
  if (isObject(a) && isObject(b)) return mergeObjects(a, b);
  throw typeError2(a, b, 'cannot be multiplied');
}

/** jq's a / b. */
export function divide(a, b) {
  if (typeOf(a) === 'number' && typeOf(b) === 'number') {
    if (b === 0) throw typeError2(a, b, 'cannot be divided because the divisor is zero');
    return a / b;
  }
  if (typeOf(a) === 'string' && typeOf(b) === 'string') return splitString(a, b);
  throw typeError2(a, b, 'cannot be divided');
}

/** jq's a % b. */
export function modulo(a, b) {
  if (typeOf(a) === 'number' && typeOf(b) === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
    const divisor = dtoi(b);
    if (divisor === 0n) throw typeError2(a, b, 'cannot be divided (remainder) because the divisor is zero');
    return divisor === -1n ? 0 : Number(dtoi(a) % divisor);
  }
  throw typeError2(a, b, 'cannot be divided (remainder)');
}

defineOperator('*', multiply);
defineOperator('/', divide);
defineOperator('%', modulo);
