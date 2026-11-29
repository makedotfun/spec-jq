// L73-sub-gsub: the builtins sub and gsub with two and three arguments. Its row is in DESIGN.md "Leaves".
//
// These are jq's own definitions (src/builtin.jq of jq-1.8.2), carried out on L70's matches:
//
//   def sub($re; s; $flags):
//      . as $in
//      | (reduce match($re; $flags) as $edit
//           ({result: [], previous: 0};
//               $in[ .previous: ($edit | .offset) ] as $gap
//               | [reduce ( $edit | .captures | .[] | select(.name != null) | { (.name) : .string } ) as $pair
//                    ({}; . + $pair) | s ] as $inserts
//               | reduce range(0; $inserts|length) as $ix (.; .result[$ix] += $gap + $inserts[$ix])
//               | .previous = ($edit | .offset + .length ) )
//             | .result[] + $in[.previous:] )
//         // $in;
//   def sub($re; s): sub($re; s; "");
//   def gsub($re; s; flags): sub($re; s; flags + "g");
//   def gsub($re; s): sub($re; s; "g");
//
// So the replacement s is a filter run once per match on that match's capture object (the named captures
// only, in pattern order, a later duplicate name overwriting an earlier one, a group that did not take
// part as null), and ALL of its outputs are collected. The state is a frontier of partial results: the ix-th
// partial is extended by (gap + the ix-th insert) at each match, a partial past the end of a match's inserts
// is left untouched (it does not even gain the gap), and a match whose inserts are empty extends nothing,
// though `previous` still moves past it, dropping its gap and its text from every partial. When the frontier
// ends empty (no match, or no insert anywhere) the `// $in` of the definition yields the input unchanged.
// The tail after the last match is appended to every partial. Concatenation is L09's add, so a null insert
// contributes nothing and a non-string insert raises jq's "string (...) and <type> (...) cannot be added"
// against the gap, exactly as the definition's `+` does.
//
// The $-arguments are value streams: the body runs once per (regex, flags) pair, the flags varying
// fastest, each stream pulled lazily, and an error in either aborts the pairs not yet reached, as a call
// of the definition does. gsub's flags are the argument's outputs each with "g" appended by add (so a
// numeric flags value raises "number (1) and string (\"g\") cannot be added" before any matching).
//
// Argument errors follow jq's order inside one pair: the input first (a non-string input cannot be
// matched), then the pattern (an array pattern is always refused here, "array (...) is not a string",
// though match itself accepts one when its flags argument is omitted; any other non-string pattern is
// "<type> (<value>) is not a string"), then the flags type and the pattern's own validity, which are
// L70's matches checks. The replacement never runs for a pair that fails these checks, nor for a match
// that does not occur.

import { evaluate } from '../core/eval.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { newObject } from '../core/value.js';
import { add } from '../eval/additive.js';
import { matches } from './regex.js';

/** The capture object of one match: jq's reduce over the named captures, in the order they come. */
function captureObject(match) {
  const out = newObject();
  for (const capture of match.captures) {
    if (capture.name !== null) out[capture.name] = capture.string;
  }
  return out;
}

/** One (regex, flags) pair: the reduce over the pair's matches, building the frontier of partials. */
function* substitute(input, regex, flags, s) {
  if (typeof input !== 'string') throw typeError(input, 'cannot be matched, as it is not a string');
  if (typeof regex !== 'string') throw typeError(regex, 'is not a string');
  const edits = matches(input, regex, flags, false);
  const points = Array.from(input);
  const result = [];
  let previous = 0;
  for (const edit of edits) {
    const gap = points.slice(previous, edit.offset).join('');
    const inserts = [...evaluate(s.node, captureObject(edit), s.env)];
    for (let ix = 0; ix < inserts.length; ix++) {
      result[ix] = add(ix < result.length ? result[ix] : null, add(gap, inserts[ix]));
    }
    previous = edit.offset + edit.length;
  }
  if (result.length === 0) {
    yield input;
    return;
  }
  const tail = points.slice(previous).join('');
  for (const partial of result) yield add(partial, tail);
}

/** The stream of (regex, flags) pairs of one call, the flags varying fastest, as a def call forks. */
function* subOutputs(input, args, global) {
  const [re, s, flagsArg] = args;
  for (const regex of evaluate(re.node, input, re.env)) {
    if (flagsArg === undefined) {
      yield* substitute(input, regex, global ? 'g' : '', s);
    } else {
      for (const flags of evaluate(flagsArg.node, input, flagsArg.env)) {
        yield* substitute(input, regex, global ? add(flags, 'g') : flags, s);
      }
    }
  }
}

defineBuiltin({ name: 'sub', arity: 2, gen: (input, args) => subOutputs(input, args, false) });
defineBuiltin({ name: 'sub', arity: 3, gen: (input, args) => subOutputs(input, args, false) });
defineBuiltin({ name: 'gsub', arity: 2, gen: (input, args) => subOutputs(input, args, true) });
defineBuiltin({ name: 'gsub', arity: 3, gen: (input, args) => subOutputs(input, args, true) });
