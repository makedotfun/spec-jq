// L70-regex: regular expressions, the builtins test and match over the Oniguruma subset jq's manual
// documents (flags g, i, x, n, s, l, p; offsets and lengths in code points). The pattern is parsed
// to an AST (parse.js), emitted as a js RegExp (emit.js), and run with a sentinel appended to the
// input so $ and \z have an end to look at (run.js). Everything below was probed against jq 1.8.2.
//
//   test/1, test/2   one boolean; match/1, match/2 yield the match objects ({offset, length, string,
//                     captures}); a non-participating capture is {offset:-1, string:null, length:0,
//                     name:null}. The regex argument is a string, or [pattern, flags?] for test/1
//                     and match/1; with a second argument it must be a plain string.
//   matches(input, regex, flags, testOnly) is jq's `_match_impl`, shared with L71/L72/L73: one
//                     boolean when testOnly, else the match objects.
//
// The translation, and where it deliberately differs from Oniguruma:
//   \d \w \s are Unicode (\p{Nd}, [\p{L}\p{M}\p{N}\p{Pc}], \p{White_Space}); \b is built from the
//   same \w class; `.` is [^\n] and \N the same; \R is (?:\r\n|[\n\v\f\r\x85\u2028\u2029]).
//   `i` folds by Unicode simple case folding (\u017f to s, \u212a to k); it never touches \p{...}, but it
//   does fold POSIX brackets ([[:upper:]] matches "a"). Inline (?i) / (?-i) / (?m) / (?s) / (?x)
//   follow Oniguruma's letters, not jq's flag letters: (?m) is line anchors, (?s) is dotall plus
//   absolute anchors; the flags argument's `m` is dotall and `s` is absolute anchors.
//   `l` is the longest match in the remaining string, leftmost on ties; `n` skips empty matches;
//   `g` advances one code point past an empty match. A backref to a group that has not captured
//   fails (js would match empty); a forward backref, or one to an ancestor group, never matches.
//   Possessive quantifiers and (?>...) run through a wrapper group, (?=(X))\N. \G is ^ (its global
//   meaning is not kept). \X is \P{M}\p{M}* and \y / \Y are grapheme-boundary approximations.
//   \g<name> inlines the named group's body; a recursive call is an error, and the inlined groups
//   do not appear in the captures. Duplicate group names are allowed; \k<name> matches any of them.

import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { evaluate } from '../core/eval.js';
import { dump } from '../core/dump.js';
import { typeOf } from '../core/value.js';
import { matches } from './regex/run.js';

export { matches };

/** test/2 and match/2 take a plain string regex, never an array, whatever the flags are. */
function checkPlainRegex(regexVal) {
  if (Array.isArray(regexVal)) throw new JqError(`${typeOf(regexVal)} (${dump(regexVal)}) is not a string`);
}

function test1(input, regexVal) {
  return matches(input, regexVal, null, true);
}

function test2(input, regexVal, flagsVal) {
  checkPlainRegex(regexVal);
  return matches(input, regexVal, flagsVal, true);
}

function* match1(input, args, _env) {
  for (const regexVal of evaluate(args[0].node, input, args[0].env)) {
    yield* matches(input, regexVal, null, false);
  }
}

function* match2(input, args, _env) {
  for (const flagsVal of evaluate(args[1].node, input, args[1].env)) {
    for (const regexVal of evaluate(args[0].node, input, args[0].env)) {
      checkPlainRegex(regexVal);
      yield* matches(input, regexVal, flagsVal, false);
    }
  }
}

defineBuiltin({ name: 'test', arity: 1, fn: test1 });
defineBuiltin({ name: 'test', arity: 2, fn: test2 });
defineBuiltin({ name: 'match', arity: 1, gen: match1 });
defineBuiltin({ name: 'match', arity: 2, gen: match2 });
