// L71-capture-scan: capture/1/2 and scan/1/2 over L70's matches(input, regex, flags, testOnly).
// capture gives, for each match, the object of its named captures (a group that does not take part is null);
// scan gives each match's string, or the array of its groups' strings when the regex has groups. Both follow
// jq-1.8.2 as probed on the 1.8.2 binary, including the asymmetries: capture's one-argument form unpacks a
// [regex, flags] array as test/match do, while scan's takes no array form; capture evaluates its flags before
// its regex, scan its regex before its flags; scan joins its flags as "g" + flags with jq's `+` (null is the
// identity, a non-string raises the `+` message) before matches() checks the input or the regex.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { newObject, typeOf } from '../core/value.js';
import { matches } from './regex.js';

/** The one-argument array form, as L70's test/match read it: a string, or [regex, flags] (a third element ignored). */
function unpackArg(val) {
  if (typeof val !== 'string' && !(Array.isArray(val) && val.length > 0)) {
    throw new JqError(`${typeOf(val)} not a string or array`);
  }
  const re = Array.isArray(val) ? val[0] : val;
  const fl = Array.isArray(val) && val.length > 1 ? val[1] : null;
  return [re, fl];
}

/** The object of a match's named captures, in group order; a group that does not take part is null. */
function captureObject(match) {
  const obj = newObject();
  for (const cap of match.captures) {
    if (cap.name !== null) obj[cap.name] = cap.string;
  }
  return obj;
}

/** One scan output: the match's string, or the array of its groups' strings when the regex has groups. */
function scanOutput(match) {
  if (match.captures.length === 0) return match.string;
  return match.captures.map((cap) => cap.string);
}

function* captureOneGen(input, [valArg]) {
  for (const val of evaluate(valArg.node, input, valArg.env)) {
    const [re, fl] = unpackArg(val);
    for (const m of matches(input, re, fl, false)) yield captureObject(m);
  }
}

function* captureTwoGen(input, [reArg, flArg]) {
  // jq evaluates capture's flags before its regex (probed: capture(error("E-re"); error("E-fl")) raises E-fl),
  // so the flags loop is outside, as in L70's match/2.
  for (const fl of evaluate(flArg.node, input, flArg.env)) {
    for (const re of evaluate(reArg.node, input, reArg.env)) {
      for (const m of matches(input, re, fl, false)) yield captureObject(m);
    }
  }
}

function* scanOneGen(input, [reArg]) {
  // scan takes no array form (probed: scan(["a"]) raises `array (["a"]) is not a string`), so the argument
  // goes to matches() as the regex, with "g" as its flags ("g" + null).
  for (const re of evaluate(reArg.node, input, reArg.env)) {
    for (const m of matches(input, re, 'g', false)) yield scanOutput(m);
  }
}

/** jq's `"g" + flags`: null is the identity of `+`, a non-string raises the `+` operator's message. */
function scanFlags(flags) {
  if (flags === null) return 'g';
  if (typeof flags !== 'string') throw typeError2('g', flags, 'cannot be added');
  return `g${flags}`;
}

function* scanTwoGen(input, [reArg, flArg]) {
  // jq evaluates scan's regex before its flags (probed: scan(error("E-re"); error("E-fl")) raises E-re), so
  // the regex loop is outside; the "g" + flags join runs before matches() checks the input or the regex
  // (probed: scan("a"; ["i"]) on 1 raises the `+` error, not the input error).
  for (const re of evaluate(reArg.node, input, reArg.env)) {
    for (const fl of evaluate(flArg.node, input, flArg.env)) {
      const joined = scanFlags(fl);
      for (const m of matches(input, re, joined, false)) yield scanOutput(m);
    }
  }
}

defineBuiltin({ name: 'capture', arity: 1, gen: captureOneGen });
defineBuiltin({ name: 'capture', arity: 2, gen: captureTwoGen });
defineBuiltin({ name: 'scan', arity: 1, gen: scanOneGen });
defineBuiltin({ name: 'scan', arity: 2, gen: scanTwoGen });
