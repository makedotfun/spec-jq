// L70-regex (parse): the pattern parser: an alternation of sequences of atoms with quantifiers.
// Flag state is carried on the parser and snapshotted onto each literal, class, dot and anchor as
// it is read, so (?i) and (?-i) scoping is exact. A quantifier with no atom is an error; a `{`
// that is not a {n,m} is literal. Groups live in groups.js, resolution in resolve.js.

import { invalidRegex } from './args.js';
import { parseEscape } from './escape.js';
import { parseClass } from './classparse.js';
import { parseGroup } from './groups.js';
import { resolvePattern } from './resolve.js';

export class Parser {
  constructor(pattern, flags) {
    this.pattern = pattern;
    this.index = 0;
    this.flags = { i: flags.ignore, dotall: flags.dotall, absolute: flags.absolute, multiline: false, x: flags.extended };
    this.groups = [];
    this.ancestors = [];
    this.nextId = 0;
  }

  /** The char at the cursor (one code point), or '' at the end. */
  peek() {
    if (this.index >= this.pattern.length) return '';
    return String.fromCodePoint(this.pattern.codePointAt(this.index));
  }

  /** The char `n` code points ahead, or '' past the end. */
  peekAt(n) {
    let i = this.index;
    for (let k = 0; k < n; k += 1) {
      if (i >= this.pattern.length) return '';
      i += this.pattern.codePointAt(i) > 0xffff ? 2 : 1;
    }
    if (i >= this.pattern.length) return '';
    return String.fromCodePoint(this.pattern.codePointAt(i));
  }

  /** Consume one code point and return it. */
  next() {
    const ch = this.peek();
    if (ch !== '') this.index += ch.length;
    return ch;
  }

  atEnd() {
    return this.index >= this.pattern.length;
  }

  expect(ch) {
    if (this.peek() !== ch) invalidRegex('unmatched parenthesis');
    this.next();
  }

  /** Skip whitespace and #-to-end-of-line comments while the `x` flag is on. */
  skipX() {
    if (!this.flags.x) return;
    for (;;) {
      const ch = this.peek();
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v') {
        this.next();
        continue;
      }
      if (ch === '#') {
        while (!this.atEnd() && this.peek() !== '\n') this.next();
        continue;
      }
      break;
    }
  }

  /** A backref node for a digit run, resolved once the group count is known. */
  noteBackref(digits) {
    const node = { t: 'backref', digits, id: this.nextId, ancestors: [...this.ancestors], maxGroup: this.groups.length, i: this.flags.i };
    this.nextId += 1;
    return node;
  }

  /** A \k<name> node, resolved once the group count is known. */
  noteBackrefName(name) {
    const node = { t: 'backrefName', name, id: this.nextId, ancestors: [...this.ancestors], maxGroup: this.groups.length, i: this.flags.i };
    this.nextId += 1;
    return node;
  }

  /** A \k<1> node: a backref by group number, resolved once the group count is known. */
  noteBackrefNum(num) {
    const node = { t: 'backrefNum', num, id: this.nextId, ancestors: [...this.ancestors], maxGroup: this.groups.length, i: this.flags.i };
    this.nextId += 1;
    return node;
  }

  /** A \g<name> node, inlined once the pattern is parsed. */
  noteSubcall(name) {
    return { t: 'subcall', name, num: null, ancestors: [...this.ancestors], maxGroup: this.groups.length };
  }

  /** A \g<1> node: a subcall by group number, inlined once the pattern is parsed. */
  noteSubcallNum(num) {
    return { t: 'subcall', name: null, num, ancestors: [...this.ancestors], maxGroup: this.groups.length };
  }

  /** One atom: a group, a class, a dot, an anchor, an escape, or a literal char. */
  parseAtom() {
    const ch = this.peek();
    if (ch === '(') {
      this.next();
      return parseGroup(this);
    }
    if (ch === '[') {
      this.next();
      return parseClass(this);
    }
    if (ch === '.') {
      this.next();
      return { t: 'dot', dotall: this.flags.dotall };
    }
    if (ch === '^') {
      this.next();
      return { t: 'anchor', kind: 'bol', line: this.flags.multiline && !this.flags.absolute };
    }
    if (ch === '$') {
      this.next();
      return { t: 'anchor', kind: 'eol', line: this.flags.multiline && !this.flags.absolute };
    }
    if (ch === '\\') {
      this.next();
      return parseEscape(this);
    }
    if (ch === '*' || ch === '+' || ch === '?') invalidRegex('target of repeat operator is not specified');
    if (ch === '') invalidRegex('end pattern');
    return { t: 'lit', ch: this.next(), i: this.flags.i };
  }

  /** {n}, {n,} or {n,m} after an atom, or null when the '{' is a literal. */
  tryBraceQuantifier() {
    let i = 1;
    let digits = '';
    while (this.peekAt(i) >= '0' && this.peekAt(i) <= '9') {
      digits += this.peekAt(i);
      i += 1;
    }
    if (digits === '') return null;
    const min = Number.parseInt(digits, 10);
    let max = min;
    if (this.peekAt(i) === ',') {
      i += 1;
      let upper = '';
      while (this.peekAt(i) >= '0' && this.peekAt(i) <= '9') {
        upper += this.peekAt(i);
        i += 1;
      }
      max = upper === '' ? null : Number.parseInt(upper, 10);
    }
    if (this.peekAt(i) !== '}') return null;
    if (max !== null && max < min) invalidRegex('upper is smaller than lower in repeat range');
    for (let j = 0; j <= i; j += 1) this.next();
    return { min, max };
  }

  /**
   * One atom with its quantifiers: greedy, lazy (?) or possessive (+). Oniguruma allows a
   * quantifier on a quantified atom (a** is a star of a star, a{2}{3} is six a's), so the
   * quantifiers stack: each one wraps the atom built so far. A quantifier on an anchor or a
   * lookaround is an error: the target of repeat operator is invalid.
   */
  parseTerm() {
    let atom = this.parseAtom();
    for (;;) {
      const q = this.peek();
      if (q !== '*' && q !== '+' && q !== '?' && q !== '{') return atom;
      let min;
      let max;
      if (q === '*') {
        this.next();
        min = 0;
        max = null;
      } else if (q === '+') {
        this.next();
        min = 1;
        max = null;
      } else if (q === '?') {
        this.next();
        min = 0;
        max = 1;
      } else {
        const parsed = this.tryBraceQuantifier();
        if (parsed === null) return atom;
        ({ min, max } = parsed);
      }
      if (atom.t === 'anchor' || atom.t === 'look') invalidRegex('target of repeat operator is invalid');
      let greedy = 'greedy';
      const suffix = this.peek();
      if (suffix === '?') {
        this.next();
        greedy = 'lazy';
      } else if (suffix === '+') {
        this.next();
        greedy = 'poss';
      }
      atom = { t: 'rep', atom, min, max, greedy };
    }
  }

  /** A sequence of terms, up to |, ) or the end. */
  parseSeq() {
    const items = [];
    for (;;) {
      this.skipX();
      const ch = this.peek();
      if (ch === '' || ch === '|' || ch === ')') break;
      items.push(this.parseTerm());
    }
    if (items.length === 0) return { t: 'empty' };
    if (items.length === 1) return items[0];
    return { t: 'seq', items };
  }

  /** An alternation of sequences. */
  parseAlt() {
    const branches = [this.parseSeq()];
    while (this.peek() === '|') {
      this.next();
      branches.push(this.parseSeq());
    }
    if (branches.length === 1) return branches[0];
    return { t: 'alt', branches };
  }

  /** Parse the pattern whole: {root, groups}, the groups in open order for the captures. */
  parse() {
    const root = this.parseAlt();
    if (!this.atEnd()) invalidRegex('unmatched close parenthesis');
    return { root: resolvePattern(this, root), groups: this.groups };
  }
}
