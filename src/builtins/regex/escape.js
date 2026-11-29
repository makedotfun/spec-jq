// L70-regex (escape): the backslash escapes of the Oniguruma subset, outside and inside a class.
// The parser `p` supplies peek/peekAt/next/atEnd/invalid, its flag state, and the note* recorders;
// this module only reads the pattern and returns a node (outside) or a member list (inside a class).
// The backslash is already consumed when parseEscape / parseClassEscape is called.

import { WORD, charMember, escMember, compMember, resolveProperty } from './tables.js';
import { invalidRegex } from './args.js';

/** \R: a line break, \r\n as one unit or a single newline char. */
const R_FRAG = '(?:\\r\\n|[\\n\\v\\f\\r\\x85\u2028\u2029])';
/** \X: one extended grapheme cluster, approximated as a base plus its marks. */
const X_FRAG = '\\P{M}\\p{M}*';
/** \O: any char. \N: any char but a newline. */
const O_FRAG = '[\\s\\S]';
const N_FRAG = '[^\\n]';

/** The one-letter escapes that are a fixed char. */
const FIXED_CHAR = { a: '\x07', e: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t' };
/** The letters jq reads as themselves: \h, \v and \C are literal letters, not escapes. */
const LITERAL_LETTER = { v: 'v', h: 'h', C: 'C' };
/** The anchors a backslash names. */
const ANCHOR = { b: 'word', B: 'nword', A: 'boa', z: 'eoa', Z: 'eoz', G: 'gstart', y: 'grapheme', Y: 'ngrapheme' };
/** The standalone class escapes, as emitted fragments. */
const CLASS_FRAG = {
  d: '\\p{Nd}', D: '\\P{Nd}', s: '\\p{White_Space}', S: '\\P{White_Space}',
  w: WORD, W: `[^${WORD.slice(1, -1)}]`, O: O_FRAG, N: N_FRAG, R: R_FRAG, X: X_FRAG,
};
/** The in-class escapes, as member lists (\w splices to its four \p members, \W to their complement). */
const WORD_MEMBERS = [escMember('\\p{L}'), escMember('\\p{M}'), escMember('\\p{N}'), escMember('\\p{Pc}')];
const CLASS_MEMBERS = {
  d: [escMember('\\p{Nd}')],
  D: [escMember('\\P{Nd}')],
  s: [escMember('\\p{White_Space}')],
  S: [escMember('\\P{White_Space}')],
  w: WORD_MEMBERS,
  W: [compMember([WORD_MEMBERS])],
};

/** Whether `ch` is a hex digit. */
function isHex(ch) {
  return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
}

/** Whether `ch` is an octal digit. */
function isOctal(ch) {
  return ch >= '0' && ch <= '7';
}

/** Read `count` hex digits, or null when one is not a hex digit. */
function readHex(p, count) {
  let value = 0;
  for (let i = 0; i < count; i += 1) {
    const ch = p.peek();
    if (!isHex(ch)) return null;
    value = value * 16 + Number.parseInt(ch, 16);
    p.next();
  }
  return value;
}

/** Read a braced hex value \x{...}, or null when it is not a valid code point. */
function readBracedHex(p) {
  let value = 0;
  let digits = 0;
  while (!p.atEnd() && isHex(p.peek())) {
    value = value * 16 + Number.parseInt(p.peek(), 16);
    p.next();
    digits += 1;
  }
  if (digits === 0 || p.peek() !== '}' || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return null;
  p.next();
  return value;
}

/** \xHH or \x{...}: the char, or null when the escape is malformed. */
function readX(p) {
  if (p.peek() === '{') {
    p.next();
    const value = readBracedHex(p);
    return value === null ? null : String.fromCodePoint(value);
  }
  const value = readHex(p, 2);
  return value === null ? null : String.fromCodePoint(value);
}

/** Read up to `max` octal digits (the first not yet consumed): {value, count}. */
function readOctal(p, max) {
  let value = 0;
  let count = 0;
  while (count < max && isOctal(p.peek())) {
    value = value * 8 + Number.parseInt(p.peek(), 8);
    p.next();
    count += 1;
  }
  return { value, count };
}

/** \p{...} / \P{...}: the members, or null when the name is invalid. The braces are required:
 * a bare \p is not a property in jq (it is the literal letter p). */
function readProperty(p, negated) {
  if (p.peek() !== '{') return null;
  p.next();
  let name = '';
  while (!p.atEnd() && p.peek() !== '}') name += p.next();
  if (p.peek() !== '}') return null;
  p.next();
  return resolveProperty(name, negated);
}

/** \k<name> / \g<name> (and the 'name' forms): the name, or null when the form is malformed. */
function readAngleName(p) {
  const open = p.peek();
  if (open !== '<' && open !== "'") return null;
  const close = open === '<' ? '>' : "'";
  p.next();
  let name = '';
  while (!p.atEnd() && p.peek() !== close) name += p.next();
  if (p.peek() !== close) return null;
  p.next();
  return name;
}

/** The \Q...\E quoted run: its literal nodes, up to \E or the end of the pattern. */
function readQuoted(p) {
  const items = [];
  while (!p.atEnd()) {
    if (p.peek() === '\\' && p.peekAt(1) === 'E') {
      p.next();
      p.next();
      break;
    }
    items.push({ t: 'lit', ch: p.next(), i: p.flags.i });
  }
  return items;
}

/** \cX: the control char for any char X (X & 0x1f), so \c@ is NUL and \c[ is ESC. */
function readControl(p) {
  const ch = p.peek();
  if (ch === '') return null;
  p.next();
  return String.fromCodePoint(ch.codePointAt(0) & 0x1f);
}

function litNode(ch, p) {
  return { t: 'lit', ch, i: p.flags.i };
}

/** The digit run after a backslash: up to three digits, for a backref or an octal. */
function readDigitRun(p) {
  let digits = '';
  while (digits.length < 3 && p.peek() >= '0' && p.peek() <= '9') digits += p.next();
  return digits;
}

/** Whether `name` is all digits (a group number for \k / \g). */
function isNumericName(name) {
  return name.length > 0 && /^[0-9]+$/.test(name);
}

/** \k<name> / \g<name>, or the numeric forms \k<1> / \g<1>: a backref or a subcall node. */
function parseRef(p, ch) {
  p.next();
  const name = readAngleName(p);
  if (name === null) invalidRegex('undefined name reference');
  if (isNumericName(name)) {
    const num = Number.parseInt(name, 10);
    return ch === 'k' ? p.noteBackrefNum(num) : p.noteSubcallNum(num);
  }
  return ch === 'k' ? p.noteBackrefName(name) : p.noteSubcall(name);
}

/** \p{...} / \P{...}: a prop node; a bare \p without braces is the literal letter. */
function parsePropEscape(p, ch) {
  p.next();
  if (p.peek() !== '{') return litNode(ch, p);
  const members = readProperty(p, ch === 'P');
  if (members === null) invalidRegex('invalid character property name');
  return { t: 'prop', members };
}

/** A digit run after a backslash: \0 starts an octal, the rest is a backref. */
function parseDigitEscape(p, ch) {
  if (ch === '0') {
    const { value } = readOctal(p, 3);
    return litNode(String.fromCodePoint(value), p);
  }
  return p.noteBackref(readDigitRun(p));
}

/** A single-letter escape after the backslash is consumed: a fixed char, a literal letter, an anchor, a class, or the letter itself. */
function parseLetterEscape(p, ch) {
  if (FIXED_CHAR[ch] !== undefined) return litNode(FIXED_CHAR[ch], p);
  if (LITERAL_LETTER[ch] !== undefined) return litNode(LITERAL_LETTER[ch], p);
  if (ANCHOR[ch] !== undefined) return { t: 'anchor', kind: ANCHOR[ch], line: p.flags.multiline && !p.flags.absolute };
  if (CLASS_FRAG[ch] !== undefined) return { t: 'frag', frag: CLASS_FRAG[ch] };
  return litNode(ch, p);
}

/**
 * One escape outside a class: a node. A digit run is a backref (resolved once the group count is
 * known); \0 starts an octal; \u is not a jq escape (it is the literal letter u); an undefined
 * escape is its letter.
 */
export function parseEscape(p) {
  const ch = p.peek();
  if (ch === '') invalidRegex('end pattern at escape');
  if (ch === 'Q') {
    p.next();
    const items = readQuoted(p);
    return items.length === 1 ? items[0] : { t: 'seq', items };
  }
  if (ch === 'k' || ch === 'g') return parseRef(p, ch);
  if (ch === 'p' || ch === 'P') return parsePropEscape(p, ch);
  if (ch === 'x') {
    p.next();
    const value = readX(p);
    if (value === null) invalidRegex('invalid hex escape');
    return litNode(value, p);
  }
  if (ch === 'c') {
    p.next();
    const value = readControl(p);
    if (value === null) invalidRegex('invalid control escape');
    return litNode(value, p);
  }
  if (ch >= '0' && ch <= '9') return parseDigitEscape(p, ch);
  p.next();
  return parseLetterEscape(p, ch);
}

/**
 * One escape inside a class: {members, single}, where `single` is the char when the escape is one
 * char (a range endpoint) and null when it is a set. A digit run in a class is an octal, never a
 * backref; \b is backspace.
 */
export function parseClassEscape(p) {
  const ch = p.peek();
  if (ch === '') invalidRegex('end pattern at escape');
  if (ch === 'b') {
    p.next();
    return { members: [charMember('\b')], single: '\b' };
  }
  if (ch === 'p' || ch === 'P') {
    p.next();
    if (p.peek() !== '{') return { members: [charMember(ch)], single: ch };
    const members = readProperty(p, ch === 'P');
    if (members === null) invalidRegex('invalid character property name');
    return { members, single: null };
  }
  if (ch === 'x') {
    p.next();
    const value = readX(p);
    if (value === null) invalidRegex('invalid hex escape');
    return { members: [charMember(value)], single: value };
  }
  if (ch === 'c') {
    p.next();
    const value = readControl(p);
    if (value === null) invalidRegex('invalid control escape');
    return { members: [charMember(value)], single: value };
  }
  if (ch >= '0' && ch <= '7') {
    const { value } = readOctal(p, 3);
    const valueChar = String.fromCodePoint(value);
    return { members: [charMember(valueChar)], single: valueChar };
  }
  if (CLASS_MEMBERS[ch] !== undefined) {
    p.next();
    return { members: CLASS_MEMBERS[ch], single: null };
  }
  p.next();
  if (FIXED_CHAR[ch] !== undefined) return { members: [charMember(FIXED_CHAR[ch])], single: FIXED_CHAR[ch] };
  if (LITERAL_LETTER[ch] !== undefined) return { members: [charMember(LITERAL_LETTER[ch])], single: LITERAL_LETTER[ch] };
  return { members: [charMember(ch)], single: ch };
}
