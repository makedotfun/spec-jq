// L73-sub-gsub: the builtins sub/2, sub/3, gsub/2 and gsub/3, over L70's matches(). The replacement runs on the
// object of the match's named captures and may yield a stream; gsub appends "g" to its flags with `+`. Its row is
// in DESIGN.md "Leaves".

import { evaluate } from '../core/eval.js';
import { defineBuiltin } from '../core/registry.js';
import { newObject } from '../core/value.js';
import { add } from '../eval/additive.js';
import { matches } from './regex.js';

// jq's `$` anchors the whole text and also before a final newline (Oniguruma `\Z`); L70's engine leaves `$` as
// end-of-text only, so an unescaped `$` outside a character class is rewritten to `\Z`'s shape before matching.
const DOLLAR_END = '(?=\\n?(?-m:$))';

// The index just past the character class opening at `start`: the `]` first after `[` or `[^` is literal.
function scanClass(pattern, start) {
  let i = start + 1;
  if (pattern[i] === '^') i += 1;
  if (pattern[i] === ']') i += 1;
  while (i < pattern.length) {
    if (pattern[i] === '\\') i += 2;
    else if (pattern[i] === ']') return i + 1;
    else i += 1;
  }
  return pattern.length;
}

// The pattern with every anchor `$` rewritten, leaving escapes, character classes and `(?#...)` comments alone.
function rewriteDollar(pattern) {
  let out = '';
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === '\\') {
      out += pattern.slice(i, i + 2);
      i += 2;
    } else if (ch === '[') {
      const end = scanClass(pattern, i);
      out += pattern.slice(i, end);
      i = end;
    } else if (ch === '(' && pattern[i + 1] === '?' && pattern[i + 2] === '#') {
      const close = pattern.indexOf(')', i + 3);
      const end = close === -1 ? pattern.length : close + 1;
      out += pattern.slice(i, end);
      i = end;
    } else if (ch === '$') {
      out += DOLLAR_END;
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

// The object of a match's named captures: each name to its string (null when the group did not take part).
function capturesObject(matchObj) {
  const obj = newObject();
  for (const cap of matchObj.captures) {
    if (cap.name !== null) obj[cap.name] = cap.string;
  }
  return obj;
}

// jq's builtin.jq `sub`, over the matches in order: each match's gap plus each output of the replacement run on
// its captures object extends result[ix]; a match whose replacement yields nothing extends nothing, so its gap
// and text are swallowed; with no result at all the input comes back unchanged.
function* substitute(input, regex, flags, repl, isGsub) {
  const effective = isGsub ? add(flags, 'g') : flags;
  const pattern = typeof regex === 'string' ? rewriteDollar(regex) : regex;
  const found = matches(input, pattern, effective, false);
  const points = Array.from(input);
  const results = [];
  let previous = 0;
  for (const matchObj of found) {
    const gap = points.slice(previous, matchObj.offset).join('');
    const inserts = [...evaluate(repl.node, capturesObject(matchObj), repl.env)];
    for (let ix = 0; ix < inserts.length; ix += 1) {
      const piece = add(gap, inserts[ix]);
      results[ix] = results[ix] === undefined ? piece : add(results[ix], piece);
    }
    previous = matchObj.offset + matchObj.length;
  }
  if (results.length === 0) {
    yield input;
    return;
  }
  const tail = points.slice(previous).join('');
  for (const result of results) yield add(result, tail);
}

// The value arguments bind as jq's def does: the regex outermost, the flags innermost; the replacement is a
// filter, run afresh on each match's captures object. A two-argument call carries no flags.
function* runSub(input, args, isGsub) {
  const [reArg, replArg, flagsArg] = args;
  for (const regex of evaluate(reArg.node, input, reArg.env)) {
    if (flagsArg === undefined) {
      yield* substitute(input, regex, null, replArg, isGsub);
    } else {
      for (const flags of evaluate(flagsArg.node, input, flagsArg.env)) {
        yield* substitute(input, regex, flags, replArg, isGsub);
      }
    }
  }
}

defineBuiltin({ name: 'sub', arity: 2, gen: (input, args) => runSub(input, args, false) });
defineBuiltin({ name: 'sub', arity: 3, gen: (input, args) => runSub(input, args, false) });
defineBuiltin({ name: 'gsub', arity: 2, gen: (input, args) => runSub(input, args, true) });
defineBuiltin({ name: 'gsub', arity: 3, gen: (input, args) => runSub(input, args, true) });
