// L70-regex: test/1, test/2, match/1 and match/2 over jq's regex subset (DESIGN.md "Regular expressions"), and
// the matches(input, regex, flags, testOnly) helper L71 to L73 build on: jq's `_match_impl`, the match objects
// ({offset, length, string, captures}) of `regex` on the string `input` under `flags` (a string or null), or one
// boolean when `testOnly`.
//
// The argument checks run in jq's own order, so the error is jq's: the one-argument forms take a string regex, or
// an array `[regex, flags]` (a third element is ignored, an empty array is no string or array at all); the
// two-argument forms take a string regex and a string-or-null flags. The input is then checked, the flags string
// validated, and the pattern compiled. Flags: `g` every match, `i` ASCII case-blind, `x` free spacing, `n` no
// empty match, `m` and `p` both letting `.` match a newline, `s` changing nothing, `l` the longest match anywhere,
// in UTF-8 bytes, the earliest on a tie.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { objectOf, typeOf } from '../core/value.js';
import { findFirst, searchAll } from './regex/engine.js';
import { parsePattern } from './regex/parse.js';

const FLAG_LETTERS = new Set(['g', 'i', 'l', 'm', 'n', 'p', 's', 'x']);

/** The flags of a flags string (or null: none), or jq's error for a bad one. */
function parseFlags(flags) {
  const out = { global: false, ignoreCase: false, dotAll: false, longest: false, findNotEmpty: false, extended: false };
  if (flags === null) return out;
  if (typeof flags !== 'string') throw typeError(flags, 'is not a string');
  for (const ch of flags) {
    if (!FLAG_LETTERS.has(ch)) throw new JqError(`${flags} is not a valid modifier string`);
    if (ch === 'g') out.global = true;
    else if (ch === 'i') out.ignoreCase = true;
    else if (ch === 'l') out.longest = true;
    else if (ch === 'm' || ch === 'p') out.dotAll = true;
    else if (ch === 'n') out.findNotEmpty = true;
    else if (ch === 'x') out.extended = true;
  }
  return out;
}

/**
 * The compiled pattern and subject of a call: `flagsArg` undefined is the one-argument form (a string regex, or an
 * array `[regex, flags]`), anything else the two-argument form (a string regex, a string-or-null flags).
 */
function prepare(input, regexArg, flagsArg) {
  let pattern;
  let flags;
  if (flagsArg === undefined) {
    if (typeof regexArg !== 'string' && (!Array.isArray(regexArg) || regexArg.length === 0)) {
      throw new JqError(`${typeOf(regexArg)} not a string or array`);
    }
    if (typeof input !== 'string') throw typeError(input, 'cannot be matched, as it is not a string');
    if (typeof regexArg === 'string') {
      pattern = regexArg;
      flags = null;
    } else {
      if (typeof regexArg[0] !== 'string') throw typeError(regexArg[0], 'is not a string');
      pattern = regexArg[0];
      if (regexArg.length > 1) {
        if (typeof regexArg[1] !== 'string') throw typeError(regexArg[1], 'is not a string');
        flags = regexArg[1];
      } else {
        flags = null;
      }
    }
  } else {
    if (typeof input !== 'string') throw typeError(input, 'cannot be matched, as it is not a string');
    if (typeof regexArg !== 'string') throw typeError(regexArg, 'is not a string');
    pattern = regexArg;
    if (flagsArg !== null && typeof flagsArg !== 'string') throw typeError(flagsArg, 'is not a string');
    flags = flagsArg;
  }
  const parsed = parseFlags(flags);
  const compiled = parsePattern(pattern, parsed);
  return { chars: [...input], ast: compiled.ast, flags: parsed, count: compiled.count, names: compiled.names };
}

/** One match object: the span in code points, and every group's span, or -1/null where it did not take part. */
function matchObject(chars, match, names) {
  const captures = [];
  for (let i = 1; i < match.caps.length; i += 1) {
    const span = match.caps[i];
    const name = names[i - 1];
    if (span === null) {
      captures.push(objectOf([['offset', -1], ['length', 0], ['string', null], ['name', name]]));
    } else {
      captures.push(
        objectOf([
          ['offset', span[0]],
          ['length', span[1] - span[0]],
          ['string', chars.slice(span[0], span[1]).join('')],
          ['name', name],
        ]),
      );
    }
  }
  return objectOf([
    ['offset', match.start],
    ['length', match.end - match.start],
    ['string', chars.slice(match.start, match.end).join('')],
    ['captures', captures],
  ]);
}

/**
 * jq's `_match_impl`: the match objects of `regex` on the string `input` under `flags` (a string or null), or one
 * boolean when `testOnly`. `regex` may also be a `[regex, flags]` array, as the one-argument forms pass it.
 */
export function matches(input, regex, flags, testOnly) {
  const prepared = prepare(input, regex, flags);
  if (testOnly) {
    return findFirst(prepared.chars, prepared.ast, prepared.flags, prepared.count) !== null;
  }
  const out = [];
  for (const match of searchAll(prepared.chars, prepared.ast, prepared.flags, prepared.count)) {
    out.push(matchObject(prepared.chars, match, prepared.names));
  }
  return out;
}

// A gen builtin is called once, its arguments as unevaluated closures {node, env}: each argument's outputs run
// the builtin in turn, the first argument varying fastest, as argCombos does for the fn builtins.
function* testOne(input, args) {
  const regex = args[0];
  for (const regexArg of evaluate(regex.node, input, regex.env)) {
    yield matches(input, regexArg, undefined, true);
  }
}

function* testTwo(input, args) {
  const [regex, flags] = args;
  for (const flagsArg of evaluate(flags.node, input, flags.env)) {
    for (const regexArg of evaluate(regex.node, input, regex.env)) {
      yield matches(input, regexArg, flagsArg, true);
    }
  }
}

function* matchOne(input, args) {
  const regex = args[0];
  for (const regexArg of evaluate(regex.node, input, regex.env)) {
    const prepared = prepare(input, regexArg, undefined);
    for (const match of searchAll(prepared.chars, prepared.ast, prepared.flags, prepared.count)) {
      yield matchObject(prepared.chars, match, prepared.names);
    }
  }
}

function* matchTwo(input, args) {
  const [regex, flags] = args;
  for (const flagsArg of evaluate(flags.node, input, flags.env)) {
    for (const regexArg of evaluate(regex.node, input, regex.env)) {
      const prepared = prepare(input, regexArg, flagsArg);
      for (const match of searchAll(prepared.chars, prepared.ast, prepared.flags, prepared.count)) {
        yield matchObject(prepared.chars, match, prepared.names);
      }
    }
  }
}

defineBuiltin({ name: 'test', arity: 1, gen: testOne });
defineBuiltin({ name: 'test', arity: 2, gen: testTwo });
defineBuiltin({ name: 'match', arity: 1, gen: matchOne });
defineBuiltin({ name: 'match', arity: 2, gen: matchTwo });
