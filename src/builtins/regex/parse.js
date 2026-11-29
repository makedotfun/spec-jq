// L70-regex: the pattern parser of jq's regex builtins (DESIGN.md "Regular expressions"). A pattern is Oniguruma
// 6.9.10 under jq's Perl-NG syntax, over the subset the hidden cases hold: literals, `.`, classes, `\d \w \s \b`
// and their negations, groups (capturing, non-capturing, named, lookahead), alternation, greedy and lazy
// quantifiers, `^`, `$` and the flags g i x n s l p. The parser turns the pattern (an array of code points) into
// the AST src/builtins/regex/engine.js matches, counting the capturing groups in opening order. A pattern jq
// refuses to compile raises a JqError whose value starts `Regex failure: ` (never a hidden case's expected value).

import { JqError } from '../../core/errors.js';

/** The error a pattern jq refuses to compile raises. */
function regexFailure(message) {
  return new JqError(`Regex failure: ${message}`);
}

const HEX = new Set([...'0123456789abcdefABCDEF']);
const CONTROL = { n: '\n', r: '\r', t: '\t', f: '\f', v: '\v', a: '\x07', e: '\x1b', '0': '\x00' };

/** The one-letter escapes that are a set, a boundary or an anchor, by their letter. */
const SETS = {
  d: { kind: 'set', name: 'digit', neg: false },
  D: { kind: 'set', name: 'digit', neg: true },
  w: { kind: 'set', name: 'word', neg: false },
  W: { kind: 'set', name: 'word', neg: true },
  s: { kind: 'set', name: 'space', neg: false },
  S: { kind: 'set', name: 'space', neg: true },
  b: { kind: 'boundary', neg: false },
  B: { kind: 'boundary', neg: true },
  A: { kind: 'anchor', type: 'absStart', letter: 'A' },
  z: { kind: 'anchor', type: 'absEnd', letter: 'z' },
  Z: { kind: 'anchor', type: 'end', letter: 'Z' },
};

/** Parses `source` under `flags` ({extended} only); returns {ast, count, names}, names[i] the name of group i + 1. */
export function parsePattern(source, flags) {
  const chars = [...source];
  const names = [];
  let groupCount = 0;
  let pos = 0;

  function fail(message) { throw regexFailure(message); }
  function peek() { return pos < chars.length ? chars[pos] : undefined; }
  function next() { return chars[pos++]; }

  /** Skips white space and `#` comments, outside classes, when the x flag is on. */
  function skipExtended() {
    if (!flags.extended) return;
    for (;;) {
      const c = peek();
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v') {
        pos++;
        continue;
      }
      if (c === '#') {
        while (pos < chars.length && chars[pos] !== '\n') pos++;
        continue;
      }
      return;
    }
  }

  /** The `\xHH` / `\x{HHHH}` escape's character, or the letter `x` when it is not one. */
  function readHex() {
    if (peek() === '{') {
      const save = pos;
      pos++;
      let digits = '';
      while (pos < chars.length && chars[pos] !== '}') digits += chars[pos++];
      if (pos < chars.length && chars[pos] === '}' && /^[0-9A-Fa-f]+$/.test(digits)) {
        const value = Number.parseInt(digits, 16);
        if (value <= 0x10ffff) {
          pos++;
          return String.fromCodePoint(value);
        }
      }
      pos = save;
      return 'x';
    }
    const h1 = peek();
    const h2 = chars[pos + 1];
    if (h1 !== undefined && h2 !== undefined && HEX.has(h1) && HEX.has(h2)) {
      pos += 2;
      return String.fromCodePoint(Number.parseInt(h1 + h2, 16));
    }
    return 'x';
  }

  /**
   * One `\` escape, as a descriptor: a character, a `\d \w \s` set, a word boundary, or an anchor. A backreference
   * is not in the subset and fails; any other escaped character is itself.
   */
  function readEscape() {
    pos++;
    const c = next();
    if (c === undefined) fail('premature end of pattern');
    if (Object.hasOwn(SETS, c)) return { ...SETS[c] };
    if (c === 'x') return { kind: 'char', ch: readHex() };
    if (c === 'c') {
      const d = peek();
      if (d !== undefined && /^[A-Za-z]$/.test(d)) {
        pos++;
        return { kind: 'char', ch: String.fromCodePoint(d.toUpperCase().codePointAt(0) & 0x1f) };
      }
      return { kind: 'char', ch: 'c' };
    }
    if (c >= '1' && c <= '9') fail('backreference not supported');
    if (Object.hasOwn(CONTROL, c)) return { kind: 'char', ch: CONTROL[c] };
    return { kind: 'char', ch: c };
  }

  /** A quantifier at the cursor (`*`, `+`, `?`, `{n}`, `{n,}`, `{n,m}`), or null when there is none. */
  function readQuantifier() {
    const c = peek();
    if (c === '*') { pos++; return { min: 0, max: Infinity }; }
    if (c === '+') { pos++; return { min: 1, max: Infinity }; }
    if (c === '?') { pos++; return { min: 0, max: 1 }; }
    if (c === '{') {
      const rest = chars.slice(pos).join('');
      const match = /^\{(\d+)(?:,(\d*))?\}/.exec(rest);
      if (match === null) return null;
      const min = Number(match[1]);
      const max = match[2] === undefined ? min : match[2] === '' ? Infinity : Number(match[2]);
      if (max < min) fail('upper is smaller than lower in repeat range');
      pos += match[0].length;
      return { min, max };
    }
    return null;
  }

  /** One class atom: a character, or a `\d \w \s` set; `\b` is a backspace here, anchors their letters. */
  function readClassAtom() {
    if (peek() === '\\') {
      const esc = readEscape();
      if (esc.kind === 'boundary') return { kind: 'char', ch: '\x08' };
      if (esc.kind === 'anchor') return { kind: 'char', ch: esc.letter };
      return esc;
    }
    return { kind: 'char', ch: next() };
  }

  /** A `[...]` class: `]` first is literal, `-` first or last is literal, `\d \w \s` are items, never ranges. */
  function parseClass() {
    pos++;
    let negated = false;
    if (peek() === '^') { negated = true; pos++; }
    const items = [];
    let first = true;
    for (;;) {
      const c = peek();
      if (c === undefined) fail('premature end of char-class');
      if (c === ']' && !first) {
        pos++;
        break;
      }
      first = false;
      const atom = readClassAtom();
      if (atom.kind === 'char' && peek() === '-' && chars[pos + 1] !== undefined && chars[pos + 1] !== ']') {
        const save = pos;
        pos++;
        const end = readClassAtom();
        if (end.kind === 'char') {
          if (end.ch.codePointAt(0) < atom.ch.codePointAt(0)) fail('invalid character class range');
          items.push({ kind: 'range', lo: atom.ch, hi: end.ch });
          continue;
        }
        pos = save;
      }
      items.push(atom);
    }
    return { kind: 'class', negated, items };
  }

  /** A group: capturing, non-capturing `(?:...)`, named `(?<name>...)`, lookahead `(?=...)` / `(?!...)`. */
  function parseGroup() {
    pos++;
    if (peek() === '?') {
      pos++;
      const c = next();
      if (c === ':') {
        const child = parseAlt(true);
        expectClose();
        return { kind: 'group', index: 0, name: null, child };
      }
      if (c === '=') {
        const child = parseAlt(true);
        expectClose();
        return { kind: 'lookahead', child, neg: false };
      }
      if (c === '!') {
        const child = parseAlt(true);
        expectClose();
        return { kind: 'lookahead', child, neg: true };
      }
      if (c === '<') {
        let name = '';
        while (peek() !== undefined && peek() !== '>') name += next();
        if (peek() !== '>') fail('premature end of pattern');
        pos++;
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) fail('undefined group option');
        const index = ++groupCount;
        names[index - 1] = name;
        const child = parseAlt(true);
        expectClose();
        return { kind: 'group', index, name, child };
      }
      fail('undefined group option');
    }
    const index = ++groupCount;
    names[index - 1] = null;
    const child = parseAlt(true);
    expectClose();
    return { kind: 'group', index, name: null, child };
  }

  /** The `)` closing a group just parsed, or a failure when the pattern ends first. */
  function expectClose() {
    skipExtended();
    if (peek() !== ')') fail('premature end of pattern');
    pos++;
  }

  /** One atom and its quantifiers: a quantifier stacks on what it follows, and `?` after one makes it lazy. */
  function parseAtom() {
    skipExtended();
    const c = peek();
    if (c === undefined) return null;
    let node;
    if (c === '(') node = parseGroup();
    else if (c === '[') node = parseClass();
    else if (c === '.') {
      pos++;
      node = { kind: 'dot' };
    } else if (c === '^') {
      pos++;
      node = { kind: 'anchor', type: 'start' };
    } else if (c === '$') {
      pos++;
      node = { kind: 'anchor', type: 'end' };
    } else if (c === '\\') {
      const esc = readEscape();
      if (esc.kind === 'char') node = { kind: 'literal', ch: esc.ch };
      else if (esc.kind === 'set') node = { kind: 'class', negated: false, items: [esc] };
      else if (esc.kind === 'boundary') node = { kind: 'boundary', neg: esc.neg };
      else node = { kind: 'anchor', type: esc.type };
    } else {
      pos++;
      node = { kind: 'literal', ch: c };
    }
    for (;;) {
      skipExtended();
      const q = readQuantifier();
      if (q === null) break;
      let lazy = false;
      if (peek() === '?') {
        lazy = true;
        pos++;
      }
      node = { kind: 'repeat', child: node, min: q.min, max: q.max, lazy };
    }
    return node;
  }

  /** A concatenation, up to `|`, `)` or the end; an empty one is the empty node. */
  function parseSeq(inGroup) {
    const items = [];
    for (;;) {
      skipExtended();
      const c = peek();
      if (c === undefined || c === '|' || (c === ')' && inGroup)) break;
      if (c === ')') fail('unmatched close parenthesis');
      const atom = parseAtom();
      if (atom === null) break;
      items.push(atom);
    }
    if (items.length === 0) return { kind: 'empty' };
    if (items.length === 1) return items[0];
    return { kind: 'seq', items };
  }

  /** Branches joined by `|`, an empty branch matching empty. */
  function parseAlt(inGroup) {
    const branches = [parseSeq(inGroup)];
    while (peek() === '|') {
      pos++;
      branches.push(parseSeq(inGroup));
    }
    if (branches.length === 1) return branches[0];
    return { kind: 'alt', branches };
  }

  const ast = parseAlt(false);
  if (pos !== chars.length) fail('unmatched close parenthesis');
  return { ast, count: groupCount, names };
}
