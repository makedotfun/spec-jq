// L52-explode-implode (claim group G06-codepoints): the builtins explode and implode, code points, surrogate
// pairs and invalid input. Its row is in DESIGN.md "Leaves". jq's own behaviour (src/builtin.c at tag
// jq-1.8.2): explode reads a string as the array of its Unicode code points; implode writes an array of
// numbers back as a string, each number truncated toward zero to an integer first, and a number that names
// no code point — negative, past U+10FFFF, or a surrogate U+D800..U+DFFF — written as U+FFFD, never an
// error. The two input errors are jq's plain message strings, not the type-error shape; a non-numeric
// element of implode is the type-error shape. Strings in this tree are well-formed (no lone surrogate:
// src/core/value.js), so explode only ever meets whole code points.

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';

const REPLACEMENT = 0xfffd;
const MAX_CODE_POINT = 0x10ffff;
const SURROGATE_FIRST = 0xd800;
const SURROGATE_LAST = 0xdfff;

/** The code points of a string, jq's `explode`; exported for L53-ascii-case, whose maps jq defines through it. */
export function explodeString(input) {
  if (typeof input !== 'string') throw new JqError('explode input must be a string');
  const out = [];
  for (let offset = 0; offset < input.length;) {
    const point = input.codePointAt(offset);
    out.push(point);
    offset += point > 0xffff ? 2 : 1;
  }
  return out;
}

/** The string an array of numbers implodes to, jq's `implode`; exported for L53-ascii-case. */
export function implodeArray(input) {
  if (!Array.isArray(input)) throw new JqError('implode input must be an array');
  let out = '';
  for (const element of input) {
    if (typeof element !== 'number') {
      throw typeError(element, "can't be imploded, unicode codepoint needs to be numeric");
    }
    out += String.fromCodePoint(codePoint(element));
  }
  return out;
}

/** The code point a number names under implode: itself when it is one, U+FFFD when it is not. */
function codePoint(number) {
  const point = Math.trunc(number);
  if (!(point >= 0 && point <= MAX_CODE_POINT)) return REPLACEMENT;
  if (point >= SURROGATE_FIRST && point <= SURROGATE_LAST) return REPLACEMENT;
  return point;
}

defineBuiltin({ name: 'explode', arity: 0, fn: explodeString });
defineBuiltin({ name: 'implode', arity: 0, fn: implodeArray });
