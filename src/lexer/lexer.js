// A scanner for jq programs: filter text into tokens, one per jq term or operator,
// throwing a JqCompileError on the first bad character. A token is {type, value,
// start, line}; a string token's value is its parts: literal text, or a token list
// for each \(...).
import { JqCompileError } from '../core/errors.js';
import { KEYWORDS, PUNCTUATION } from '../core/syntax.js';

const NUMBER_RE = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/;
const SURROGATE_HIGH_START = 0xd800;
const SURROGATE_HIGH_END = 0xdbff;
const SURROGATE_LOW_START = 0xdc00;
const SURROGATE_LOW_END = 0xdfff;
const REPLACEMENT = '�';

function isIdentStart(char) {
  return char === '_' || (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z');
}

function isIdentContinue(char) {
  return isIdentStart(char) || (char >= '0' && char <= '9');
}

function isDigit(char) {
  return char >= '0' && char <= '9';
}

function isHexDigit(char) {
  return isDigit(char) || (char >= 'a' && char <= 'f') || (char >= 'A' && char <= 'F');
}

class Scanner {
  constructor(text) {
    this.text = text;
    this.i = 0;
    this.line = 1;
  }

  get done() { return this.i >= this.text.length; }

  charAt(index) { return index < this.text.length ? this.text[index] : ''; }

  get current() { return this.charAt(this.i); }

  get nextChar() { return this.charAt(this.i + 1); }

  fail(message) { throw new JqCompileError(`${message} at line ${this.line}`); }

  skipSpaceAndComments() {
    for (;;) {
      if (this.done) return;
      const c = this.current;
      if (c === ' ' || c === '\t' || c === '\r') {
        this.i += 1;
        continue;
      }
      if (c === '\n') {
        this.i += 1;
        this.line += 1;
        continue;
      }
      if (c === '#') {
        this.skipComment();
        continue;
      }
      return;
    }
  }

  skipComment() {
    this.i += 1;
    for (;;) {
      if (this.done) return;
      const c = this.current;
      if (c === '\\' && this.nextChar === '\n') {
        this.i += 2;
        this.line += 1;
        continue;
      }
      if (c === '\\' && this.nextChar === '\\') {
        this.i += 2;
        continue;
      }
      if (c === '\n') {
        this.i += 1;
        this.line += 1;
        return;
      }
      this.i += 1;
    }
  }

  readName() {
    let name = '';
    while (!this.done && isIdentContinue(this.current)) {
      name += this.current;
      this.i += 1;
    }
    for (;;) {
      if (this.current === ':' && this.nextChar === ':' && isIdentStart(this.charAt(this.i + 2))) {
        name += '::';
        this.i += 2;
        while (!this.done && isIdentContinue(this.current)) {
          name += this.current;
          this.i += 1;
        }
        continue;
      }
      return name;
    }
  }

  readHex4() {
    let code = 0;
    for (let k = 0; k < 4; k += 1) {
      const c = this.current;
      if (!isHexDigit(c)) this.fail('invalid unicode escape');
      code = code * 16 + parseInt(c, 16);
      this.i += 1;
    }
    return code;
  }

  lexNumber(start, line) {
    const match = NUMBER_RE.exec(this.text.slice(this.i));
    if (match === null) this.fail('expected a number');
    this.i += match[0].length;
    return { type: 'number', value: Number(match[0]), text: match[0], start, line };
  }

  lexField(start, line) {
    this.i += 1;
    const name = this.readName();
    return { type: 'field', value: name, start, line };
  }

  lexBinding(start, line) {
    const rest = this.text.slice(this.i);
    if (rest.startsWith('$__loc__') && !isIdentContinue(rest.charAt(7))) {
      this.i += 7;
      return { type: 'keyword', value: '$__loc__', start, line };
    }
    this.i += 1;
    if (!isIdentStart(this.current)) {
      return { type: 'punct', value: '$', start, line };
    }
    const name = this.readName();
    return { type: 'binding', value: name, start, line };
  }

  lexFormat(start, line) {
    this.i += 1;
    if (!isIdentStart(this.current)) this.fail('expected a format name after @');
    const name = this.readName();
    return { type: 'format', value: name, start, line };
  }

  lexName(start, line) {
    const name = this.readName();
    if (KEYWORDS.has(name)) return { type: 'keyword', value: name, start, line };
    return { type: 'ident', value: name, start, line };
  }

  lexUnicodeEscape() {
    const code = this.readHex4();
    if (code >= SURROGATE_HIGH_START && code <= SURROGATE_HIGH_END) {
      if (this.current === '\\' && this.nextChar === 'u') {
        this.i += 2;
        const low = this.readHex4();
        if (low >= SURROGATE_LOW_START && low <= SURROGATE_LOW_END) {
          return String.fromCodePoint(0x10000 + ((code - SURROGATE_HIGH_START) << 10) + (low - SURROGATE_LOW_START));
        }
      }
      this.fail('invalid surrogate pair');
    }
    if (code >= SURROGATE_LOW_START && code <= SURROGATE_LOW_END) return REPLACEMENT;
    return String.fromCharCode(code);
  }

  lexInterpolation() {
    const tokens = [];
    let depth = 0;
    for (;;) {
      this.skipSpaceAndComments();
      const start = this.i;
      const line = this.line;
      if (this.done) this.fail('unterminated interpolation');
      const token = this.nextToken(start, line);
      if (token.type === 'punct' && token.value === '(') {
        depth += 1;
        tokens.push(token);
        continue;
      }
      if (token.type === 'punct' && token.value === ')') {
        if (depth === 0) {
          tokens.push({ type: 'eof', value: null, start, line });
          return tokens;
        }
        depth -= 1;
        tokens.push(token);
        continue;
      }
      tokens.push(token);
    }
  }

  lexEscape() {
    this.i += 1;
    if (this.done) this.fail('unterminated string');
    const c = this.current;
    this.i += 1;
    if (c === '"') return '"';
    if (c === '\\') return '\\';
    if (c === '/') return '/';
    if (c === 'b') return '\b';
    if (c === 'f') return '\f';
    if (c === 'n') return '\n';
    if (c === 'r') return '\r';
    if (c === 't') return '\t';
    if (c === 'u') return this.lexUnicodeEscape();
    if (c === '(') return this.lexInterpolation();
    this.fail(`invalid escape \\${c}`);
    return '';
  }

  lexString(start, line) {
    this.i += 1;
    const parts = [];
    let buffer = '';
    for (;;) {
      if (this.done) this.fail('unterminated string');
      const c = this.current;
      if (c === '"') {
        this.i += 1;
        parts.push(buffer);
        return { type: 'string', value: parts, start, line };
      }
      if (c === '\n') {
        buffer += c;
        this.i += 1;
        this.line += 1;
        continue;
      }
      if (c === '\\') {
        const escaped = this.lexEscape();
        if (typeof escaped === 'string') {
          buffer += escaped;
          continue;
        }
        parts.push(buffer);
        parts.push(escaped);
        buffer = '';
        continue;
      }
      buffer += c;
      this.i += 1;
    }
  }

  nextToken(start, line) {
    const c = this.current;
    if (c === '"') return this.lexString(start, line);
    if (isDigit(c) || (c === '.' && isDigit(this.nextChar))) return this.lexNumber(start, line);
    if (c === '.') {
      if (this.nextChar === '.') {
        this.i += 2;
        return { type: 'punct', value: '..', start, line };
      }
      if (isIdentStart(this.nextChar)) return this.lexField(start, line);
      this.i += 1;
      return { type: 'punct', value: '.', start, line };
    }
    if (c === '$') return this.lexBinding(start, line);
    if (c === '@') return this.lexFormat(start, line);
    if (isIdentStart(c)) return this.lexName(start, line);
    for (const punct of PUNCTUATION) {
      if (this.text.startsWith(punct, this.i)) {
        this.i += punct.length;
        return { type: 'punct', value: punct, start, line };
      }
    }
    this.fail(`unexpected character ${JSON.stringify(c)}`);
    return null;
  }
}

export function tokenize(text) {
  const scanner = new Scanner(text);
  const tokens = [];
  for (;;) {
    scanner.skipSpaceAndComments();
    const start = scanner.i;
    const line = scanner.line;
    if (scanner.done) {
      tokens.push({ type: 'eof', value: null, start, line });
      return tokens;
    }
    tokens.push(scanner.nextToken(start, line));
  }
}
