// L70-regex (args): the argument forms of test and match, and the flags string, exactly as jq 1.8.2
// validates them. The order is fixed by probing: the regex argument first, then the flags argument,
// then the input, then the pattern itself (1 | test("(") raises the input error, not the regex one).
//
//   test/1, match/1   the regex may be a string, or an array [pattern, flags?] (1-2 elements; a
//                     third is ignored, a null second is no flags)
//   test/2, match/2   the regex must be a plain string, the flags a string or null; an array regex
//                     raises `<type> (<dump>) is not a string` even when the flags are null

import { JqError } from '../../core/errors.js';
import { dump } from '../../core/dump.js';
import { typeOf } from '../../core/value.js';

/** An invalid regular expression: jq's message, whose text is never compared. */
export function invalidRegex(message) {
  throw new JqError(`Regex failure: ${message}`);
}

/** The flags of a flags string (or null): g, i, x, n, s, l, p; m is dotall, s is absolute anchors. */
export function parseFlags(flags) {
  const parsed = { global: false, ignore: false, dotall: false, absolute: false, notEmpty: false, longest: false, extended: false };
  if (flags === null) return parsed;
  for (const ch of flags) {
    if (ch === 'g') parsed.global = true;
    else if (ch === 'i') parsed.ignore = true;
    else if (ch === 'm') parsed.dotall = true;
    else if (ch === 'n') parsed.notEmpty = true;
    else if (ch === 'p') { parsed.dotall = true; parsed.absolute = true; }
    else if (ch === 's') parsed.absolute = true;
    else if (ch === 'x') parsed.extended = true;
    else if (ch === 'l') parsed.longest = true;
    else throw new JqError(`${flags} is not a valid modifier string`);
  }
  return parsed;
}

/** `<type> (<dump>) is not a string`, for an argument that must be a string (or null). */
function notAString(value) {
  throw new JqError(`${typeOf(value)} (${dump(value)}) is not a string`);
}

/**
 * The {pattern, flags} of a regex argument that may be a string or an array, for test/1 and match/1.
 * An array holds [pattern, flags?]; a third element is ignored, a null second is no flags.
 */
export function normalizeRegexArg(value) {
  if (typeof value === 'string') return { pattern: value, flags: null };
  if (Array.isArray(value)) {
    if (value.length === 0) throw new JqError('array not a string or array');
    const pattern = value[0];
    if (typeof pattern !== 'string') notAString(pattern);
    let flags = null;
    if (value.length > 1) {
      const second = value[1];
      if (second !== null && typeof second !== 'string') notAString(second);
      flags = second;
    }
    return { pattern, flags };
  }
  throw new JqError(`${typeOf(value)} not a string or array`);
}

/**
 * The {pattern, flags} of a regex argument for test/2 and match/2, where the regex must be a plain
 * string and the flags a string or null. The regex is checked before the flags.
 */
export function normalizeRegexArgWithFlags(value, flags) {
  if (typeof value !== 'string') notAString(value);
  if (flags !== null && typeof flags !== 'string') notAString(flags);
  return { pattern: value, flags };
}

/** The input of test and match must be a string. */
export function checkInput(input) {
  if (typeof input !== 'string') throw new JqError(`${typeOf(input)} (${dump(input)}) cannot be matched, as it is not a string`);
}
