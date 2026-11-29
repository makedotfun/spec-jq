// L48-convert: tostring, tojson, tonumber and toboolean. tojson is jq's dump, which writes "<skipped: too deep>"
// for any value nested past depth 10000; tonumber reads a string as jq's number literal (decNumber's forms: a sign,
// digits with an optional point and exponent, or inf/infinity/nan in any case, a nan's payload all zeros). Its row
// is in DESIGN.md "Leaves".

import { formatNumber, formatString } from '../core/dump.js';
import { LiteralNumber } from '../core/literal.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';

const MAX_DEPTH = 10000;

// jq's dump of `value`, on an explicit stack: a value deeper than MAX_DEPTH is "<skipped: too deep>".
function dumpDeep(value) {
  const parts = [];
  const stack = [{ value, depth: 0, i: -1, keys: null }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    const v = frame.value;
    if (frame.i === -1) {
      if (frame.depth > MAX_DEPTH) {
        parts.push('<skipped: too deep>');
        stack.pop();
        continue;
      }
      if (v === null || typeof v !== 'object' || v instanceof LiteralNumber) {
        parts.push(scalarText(v));
        stack.pop();
        continue;
      }
      frame.keys = Array.isArray(v) ? null : Object.keys(v);
      frame.i = 0;
      parts.push(Array.isArray(v) ? '[' : '{');
      continue;
    }
    const len = Array.isArray(v) ? v.length : frame.keys.length;
    if (frame.i >= len) {
      parts.push(Array.isArray(v) ? ']' : '}');
      stack.pop();
      continue;
    }
    if (frame.i > 0) parts.push(',');
    const key = Array.isArray(v) ? frame.i : frame.keys[frame.i];
    frame.i += 1;
    if (!Array.isArray(v)) parts.push(`${formatString(key)}:`);
    stack.push({ value: v[key], depth: frame.depth + 1, i: -1, keys: null });
  }
  return parts.join('');
}

function scalarText(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return formatNumber(v);
  if (typeof v === 'string') return formatString(v);
  return v.text; // a LiteralNumber writes its own text
}

const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const SPECIAL_TEXT = /^([+-]?)(?:inf(?:inity)?|s?nan0*)$/i;

function tonumber(input) {
  if (typeof input === 'number') return input;
  if (typeof input === 'string') {
    if (NUMBER_TEXT.test(input)) return Number(input);
    const special = SPECIAL_TEXT.exec(input);
    if (special !== null) {
      if (/nan/i.test(input)) return NaN;
      return special[1] === '-' ? -Infinity : Infinity;
    }
  }
  throw typeError(input, 'cannot be parsed as a number');
}

function toboolean(input) {
  if (typeof input === 'boolean') return input;
  if (input === 'true') return true;
  if (input === 'false') return false;
  throw typeError(input, 'cannot be parsed as a boolean');
}

defineBuiltin({ name: 'tostring', arity: 0, fn: (input) => (typeof input === 'string' ? input : dumpDeep(input)) });
defineBuiltin({ name: 'tojson', arity: 0, fn: dumpDeep });
defineBuiltin({ name: 'tonumber', arity: 0, fn: tonumber });
defineBuiltin({ name: 'toboolean', arity: 0, fn: toboolean });
