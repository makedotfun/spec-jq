// L70-regex: the builtins test and match over the Oniguruma subset jq's manual documents: flags g, i, x, n, s, m, l
// and p; offsets and lengths in code points. JavaScript's RegExp is the engine; `translate` prepares the pattern.

import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { typeOf } from '../core/value.js';
import { defineBuiltin } from '../core/registry.js';
import { compile } from './regex/translate.js';

const VALID_FLAGS = 'gixnsmpl';

// --- messages (jq-1.8.2's own wording) ------------------------------------------------------------------------------

function cannotMatch(value) {
  return new JqError(`${describe(value)} cannot be matched, as it is not a string`);
}

function isNotString(value) {
  return new JqError(`${describe(value)} is not a string`);
}

function notStringOrArray(value) {
  return new JqError(`${typeOf(value)} not a string or array`);
}

function modifierString(flags) {
  for (const letter of flags) {
    if (!VALID_FLAGS.includes(letter)) throw new JqError(`${letter} is not a valid modifier string`);
  }
  return flags;
}

// --- matching -------------------------------------------------------------------------------------------------------

function advance(text, at) {
  let next = at + 1;
  if (next < text.length && (text.charCodeAt(next) & 0xfc00) === 0xdc00 && (text.charCodeAt(next - 1) & 0xfc00) === 0xd800) next += 1;
  return next;
}

function pointMap(text) {
  const map = new Array(text.length + 1);
  let point = 0;
  for (let i = 0; i < text.length; i++) {
    map[i] = point;
    const low = (text.charCodeAt(i) & 0xfc00) === 0xdc00;
    const high = i > 0 && (text.charCodeAt(i - 1) & 0xfc00) === 0xd800;
    if (!(low && high)) point += 1;
  }
  map[text.length] = point;
  return map;
}

function boundaryAt(text, s) {
  return s === 0 || (text.charCodeAt(s) & 0xfc00) !== 0xdc00 || (text.charCodeAt(s - 1) & 0xfc00) !== 0xd800;
}

function longestOver(compiled, text, from) {
  const at = new RegExp(compiled.source, `${compiled.jsFlags}yd`);
  const exact = new RegExp(`^(?:${compiled.source})$`, compiled.jsFlags + 'd');
  let best = null;
  for (let s = from; s <= text.length; s++) {
    if (!boundaryAt(text, s)) continue;
    at.lastIndex = s;
    if (!at.test(text)) continue;
    let found = null;
    for (let end = text.length; end > s; end--) {
      if (!boundaryAt(text, end)) continue;
      const slice = text.slice(s, end);
      if (exact.test(slice)) {
        found = { start: s, end, match: exact.exec(slice), base: s };
        break;
      }
    }
    if (found === null) found = { start: s, end: s, match: exact.exec(''), base: s };
    if (best === null || found.end - found.start > best.end - best.start) best = found;
  }
  return best;
}

function simpleSource(compiled) {
  return !/[\^$]|\\[bB]|\(\?<?[=!]/.test(compiled.source);
}

function* rawMatches(text, compiled, letters, from = 0) {
  if (letters.includes('l') && simpleSource(compiled)) {
    let pos = from;
    for (;;) {
      const hit = longestOver(compiled, text, pos);
      if (hit === null) return;
      const span = { ...hit, text: text.slice(hit.start, hit.end) };
      if (!(span.text === '' && letters.includes('n'))) yield span;
      if (!letters.includes('g')) return;
      pos = hit.end > hit.start ? hit.end : advance(text, hit.start);
      if (pos > text.length) return;
    }
  }
  let pos = from;
  for (;;) {
    compiled.regex.lastIndex = pos;
    const m = compiled.regex.exec(text);
    if (m === null) return;
    const end = m.index + m[0].length;
    const skip = m[0] === '' && letters.includes('n');
    if (!skip) yield { start: m.index, end, text: m[0], match: m };
    if (!letters.includes('g') && !skip) return;
    pos = m[0] === '' ? advance(text, m.index) : end;
    if (pos > text.length) return;
  }
}

function captureOf(hit, index, map, names) {
  const name = names[index] ?? null;
  const base = hit.base ?? 0;
  const group = hit.match === undefined ? undefined : hit.match.indices[index + 1];
  if (group === undefined) return { offset: -1, length: 0, string: null, name };
  const offset = map[group[0] + base];
  return { offset, length: map[group[1] + base] - offset, string: hit.match[index + 1], name };
}

function matchObject(hit, map, compiled) {
  const offset = map[hit.start];
  const out = { offset, length: map[hit.end] - offset, string: hit.text, captures: [] };
  const count = hit.match === undefined ? compiled.names.length : hit.match.length - 1;
  for (let i = 0; i < count; i++) {
    let cap = captureOf(hit, i, map, compiled.names);
    const tail = compiled.tails[i];
    if (tail !== undefined && (tail.mode === '*' || cap.string === null)) {
      cap = { offset: map[hit.end], length: 0, string: '', name: cap.name };
    }
    out.captures.push(cap);
  }
  return out;
}

/**
 * One binding of the builtins: the subject, then the pattern (a string, or the one-argument form's [pattern, flags]),
 * then the flags. The type-level refusals run in jq's order: the pattern's kind, the subject, the pair's own checks.
 */
export function matches(input, pattern, flags, testOnly) {
  if (typeof input !== 'string') throw cannotMatch(input);
  let pat = pattern;
  let fl = flags;
  if (Array.isArray(pattern)) {
    if (typeof pattern[0] !== 'string') throw isNotString(pattern[0]);
    pat = pattern[0];
    fl = pattern.length > 1 ? pattern[1] : null;
  }
  if (fl !== null && fl !== undefined && typeof fl !== 'string') throw isNotString(fl);
  const letters = fl === null || fl === undefined ? '' : modifierString(fl);
  const compiled = compile(pat, letters);
  if (testOnly) {
    for (const hit of rawMatches(input, compiled, letters)) return hit.text !== '' || !letters.includes('n');
    return false;
  }
  const map = pointMap(input);
  const out = [];
  for (const hit of rawMatches(input, compiled, letters)) out.push(matchObject(hit, map, compiled));
  return out;
}

// --- the builtins ---------------------------------------------------------------------------------------------------

function* evalOne(input, argRefs, testOnly) {
  const run = (ref) => (ref === undefined ? [] : [...evaluate(ref.node, input, ref.env)]);
  const pats = run(argRefs[0]);
  const two = argRefs[1] !== undefined;
  const flagvals = two ? run(argRefs[1]) : [];
  for (const raw of pats) {
    if (Array.isArray(raw) ? raw.length === 0 : typeof raw !== 'string') throw notStringOrArray(raw);
    if (typeof input !== 'string') throw cannotMatch(input);
    if (!two) {
      const out = matches(input, raw, null, testOnly);
      if (Array.isArray(out)) yield* out;
      else yield out;
      continue;
    }
    if (Array.isArray(raw)) throw isNotString(raw);
    for (const fv of flagvals) {
      if (fv !== null && typeof fv !== 'string') throw isNotString(fv);
      const out = matches(input, raw, fv, testOnly);
      if (Array.isArray(out)) yield* out;
      else yield out;
    }
  }
}

function testBuiltin(testOnly) {
  return function* (input, argRefs) {
    yield* evalOne(input, argRefs, testOnly);
  };
}

defineBuiltin({ name: 'test', arity: 1, gen: testBuiltin(true) });
defineBuiltin({ name: 'test', arity: 2, gen: testBuiltin(true) });
defineBuiltin({ name: 'match', arity: 1, gen: testBuiltin(false) });
defineBuiltin({ name: 'match', arity: 2, gen: testBuiltin(false) });
