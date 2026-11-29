// L72-split-regex: the builtins split(re; flags), splits(re) and splits(re; flags). Its row is in DESIGN.md
// "Leaves". It reuses L70's regex engine: the separator matches are L70's `matches`, and this leaf only
// cuts the input between them.
//
// jq's split cuts the input at every match of the separator: the piece before a match, then the piece
// after it, keeping every empty piece, at both ends included. An empty match cuts at its position and the
// search resumes one byte past it, so a multi-byte code point is cut again at each of its remaining bytes
// (each of those cuts lands on the next code point, an empty piece); a non-empty match resumes at its end.
// With the "n" flag the empty matches are skipped instead (L70's matches does that). The "g" flag is
// accepted and changes nothing, split is global already, and "l" takes the longest match, as L70 does.
//
// Two of jq's behaviours need a translation before L70's engine sees the pattern. jq's `$` matches at the
// end of the string and before a trailing newline, while JavaScript's `$` matches at the end only, and
// jq's line anchors match after a newline only, never before `\r` or at the end after a trailing newline,
// while JavaScript's `(?m:^)` and `(?m:$)` match there too. So a bare `$` becomes `(?=\n?(?-m:$))`
// (L70's own `\Z` shape) where it is not a line anchor and `(?:(?=\n)|(?-m:$))` where it is, and a bare
// `^` where it is a line anchor becomes `(?:(?-m:^)|(?<=\n)(?=[\s\S]))`; whether an anchor is a line
// anchor follows the inline `(?m...)` modifiers alone, never the flags. And jq appends "g" to the flags
// before it checks them, so a non-string flags value fails with `X and string ("g") cannot be added` and
// a bad flag fails with `<flags>g is not a valid modifier string`, both before the pattern is compiled.
// The arguments run regex first, then flags, as jq does for split (match runs them the other way round).

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { typeError, typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { matches } from './regex.js';

/** The flags jq accepts, after it appends "g" (jq-1.8.2's flag set). */
const FLAG_CHARS = new Set(['g', 'i', 'm', 'n', 'p', 's', 'x', 'l']);

/** jq's `$` where it is not a line anchor: the end of the string, or before one trailing newline. */
const DOLLAR_END = '(?=\\n?(?-m:$))';
/** jq's `$` where it is a line anchor: before a newline, or at the end (never before `\r`). */
const DOLLAR_LINE = '(?:(?=\\n)|(?-m:$))';
/** jq's `^` where it is a line anchor: the start of the string, or after a newline with more to come. */
const CARET_LINE = '(?:(?-m:^)|(?<=\\n)(?=[\\s\\S]))';

/** jq's flags check, before the pattern compiles: a non-string flags value is added to "g". */
function checkFlags(flags) {
  if (flags === null) return;
  if (typeof flags !== 'string') throw typeError2(flags, 'g', 'cannot be added');
  const combined = `${flags}g`;
  for (const ch of combined) {
    if (!FLAG_CHARS.has(ch)) throw new JqError(`${combined} is not a valid modifier string`);
  }
}

/** How many UTF-8 bytes one code point takes. */
function utf8Length(cp) {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/** The UTF-16 index of every code point of `input`, with `input.length` at the end. */
function codePointStarts(input) {
  const starts = [];
  let i = 0;
  while (i < input.length) {
    starts.push(i);
    i += input.codePointAt(i) > 0xffff ? 2 : 1;
  }
  starts.push(input.length);
  return starts;
}

/** The end index of the character class starting at `i` (`pattern[i]` is `[`), classes copied whole. */
function classEnd(pattern, i) {
  let j = i + 1;
  if (pattern[j] === '^') j += 1;
  if (pattern[j] === ']') j += 1;
  while (j < pattern.length && pattern[j] !== ']') j += pattern[j] === '\\' ? 2 : 1;
  return j < pattern.length ? j + 1 : j;
}

/** The end index of the `(?#...)` comment starting at `i`, comments copied whole. */
function commentEnd(pattern, i) {
  let j = i + 3;
  while (j < pattern.length && pattern[j] !== ')') j += pattern[j] === '\\' ? 2 : 1;
  return j < pattern.length ? j + 1 : j;
}

/**
 * The inline modifiers at `pos` (`pattern[pos]` is `(`, `pattern[pos + 1]` is `?`): whether they leave
 * multiline on, whether they scope a group (`:`) or run on (`)`), and where they end; null when the group
 * is not a modifier group. Only `m` moves the anchors; `i`, `s` and `x` are accepted and ignored.
 * Mirrors L70's parseModifierGroup, including a second `-` ignored.
 */
function readModifiers(pattern, pos, multiline) {
  let i = pos + 2;
  let ml = multiline;
  let neg = false;
  while (i < pattern.length && pattern[i] !== ':' && pattern[i] !== ')') {
    const c = pattern[i];
    if (c === '-') { if (!neg) neg = true; }
    else if (c === 'm') { ml = !neg; }
    else if (c === 'i' || c === 's' || c === 'x') { /* no effect on the anchors */ }
    else return null;
    i += 1;
  }
  if (i >= pattern.length) return null;
  return { ml, scoped: pattern[i] === ':', next: i + 1 };
}

/**
 * A group opening at `i` (`pattern[i]` is `(`): where it ends, whether multiline is on inside it, and
 * whether it scopes a group (so `)` restores the state outside it). A comment is not a group.
 */
function readGroupOpen(pattern, i, ml) {
  if (pattern[i + 1] !== '?') return { next: i + 1, ml, push: true };
  const tag = pattern[i + 2];
  if (tag === '#') return { next: commentEnd(pattern, i), ml, push: false };
  if (tag === ':' || tag === '=' || tag === '!') return { next: i + 3, ml, push: true };
  if (tag === '<' && (pattern[i + 3] === '=' || pattern[i + 3] === '!')) {
    return { next: i + 4, ml, push: true };
  }
  if (tag === '<' || (tag === 'P' && pattern[i + 3] === '<')) {
    const start = tag === '<' ? i + 3 : i + 4;
    const close = pattern.indexOf('>', start);
    if (close !== -1) return { next: close + 1, ml, push: true };
  }
  const mod = readModifiers(pattern, i, ml);
  if (mod !== null) return { next: mod.next, ml: mod.ml, push: mod.scoped };
  return { next: i + 1, ml, push: true };
}

/**
 * Rewrites the anchors JavaScript reads differently from Oniguruma: a `$` that is not a line anchor as
 * the end-or-before-trailing-newline lookahead, a `$` that is one as before-a-newline-or-at-end, and a
 * `^` that is a line anchor as start-of-string-or-after-a-newline-with-more-to-come. A `$` or `^` that is
 * not a line anchor is left alone (JavaScript already reads it as the start or the end), as is one inside
 * a character class, an escape or a `(?#...)` comment.
 */
function translateAnchors(pattern) {
  let out = '';
  let ml = false;
  const stack = [];
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === '\\') { out += pattern.slice(i, i + 2); i += 2; continue; }
    if (ch === '[') { const end = classEnd(pattern, i); out += pattern.slice(i, end); i = end; continue; }
    if (ch === '(') {
      const open = readGroupOpen(pattern, i, ml);
      if (open.push) stack.push(ml);
      ml = open.ml;
      out += pattern.slice(i, open.next);
      i = open.next;
      continue;
    }
    if (ch === ')') {
      const frame = stack.pop();
      if (frame !== undefined) ml = frame;
      out += ')';
      i += 1;
      continue;
    }
    if (ch === '$') { out += ml ? DOLLAR_LINE : DOLLAR_END; i += 1; continue; }
    if (ch === '^' && ml) { out += CARET_LINE; i += 1; continue; }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * The matches of L70's engine, with jq's byte-wise advance after an empty match folded in: an empty match
 * on a multi-byte code point is found again at each of the code point's remaining bytes, and each of those
 * cuts lands on the next code point, so it is an extra empty match there.
 */
function splitMatches(input, regex, flags) {
  const found = matches(input, translateAnchors(regex), flags, false);
  const starts = codePointStarts(input);
  const total = starts.length - 1;
  const out = [];
  for (const m of found) {
    out.push(m);
    if (m.length === 0 && m.offset < total) {
      const cp = input.codePointAt(starts[m.offset]);
      for (let k = utf8Length(cp) - 1; k > 0; k -= 1) out.push({ offset: m.offset + 1, length: 0 });
    }
  }
  return out;
}

/** The input cut at the matches: the piece before each match, then the rest. */
function piecesOf(input, found) {
  const starts = codePointStarts(input);
  const total = starts.length - 1;
  const pieces = [];
  let start = 0;
  for (const m of found) {
    pieces.push(input.slice(starts[start], starts[m.offset]));
    start = m.length === 0 ? m.offset : m.offset + m.length;
  }
  pieces.push(input.slice(starts[start], starts[total]));
  return pieces;
}

/** split(re; flags) after jq's checks, in jq's order: input, regex, flags, then the compile. The flags
 * reach L70's engine with "g" appended, as jq appends it: split is global, and without it L70's engine
 * answers the first match only. */
function splitPieces(input, regex, flags) {
  if (typeof input !== 'string') throw typeError(input, 'cannot be matched, as it is not a string');
  if (typeof regex !== 'string') throw typeError(regex, 'is not a string');
  checkFlags(flags);
  return piecesOf(input, splitMatches(input, regex, flags === null ? 'g' : `${flags}g`));
}

/** split(re; flags): one array per combination of the regex and the flags. The regex runs first. */
function* splitTwoGen(input, [reArg, flArg]) {
  for (const re of evaluate(reArg.node, input, reArg.env)) {
    for (const fl of evaluate(flArg.node, input, flArg.env)) {
      yield splitPieces(input, re, fl);
    }
  }
}

/** splits(re): each piece on its own, flags null. */
function* splitsOneGen(input, [reArg]) {
  for (const re of evaluate(reArg.node, input, reArg.env)) {
    yield* splitPieces(input, re, null);
  }
}

/** splits(re; flags): each piece on its own. The regex runs first. */
function* splitsTwoGen(input, [reArg, flArg]) {
  for (const re of evaluate(reArg.node, input, reArg.env)) {
    for (const fl of evaluate(flArg.node, input, flArg.env)) {
      yield* splitPieces(input, re, fl);
    }
  }
}

defineBuiltin({ name: 'split', arity: 2, gen: splitTwoGen });
defineBuiltin({ name: 'splits', arity: 1, gen: splitsOneGen });
defineBuiltin({ name: 'splits', arity: 2, gen: splitsTwoGen });
