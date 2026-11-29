// L49-fromjson: the parser of jq's JSON text parser (jv_parse.c at jq-1.8.2). One character of lookahead:
// peek() reads ahead (the column counts it, as jq's does) and read() takes it without counting twice.
// Columns count UTF-8 bytes on the line; a line feed starts a new line at column 0.

import { JqError } from '../../core/errors.js';
import { utf8Length } from '../../core/dump.js';
import { newObject, wellFormed } from '../../core/value.js';
import {
  HEX4,
  SIMPLE_ESCAPES,
  displayInput,
  isHighSurrogate,
  isLowSurrogate,
  isWhitespace,
  isWordChar,
  numberOfWord,
} from './helpers.js';

export class Parser {
  constructor(text) {
    this.input = text;
    this.chars = Array.from(text);
    this.index = 0;
    this.line = 1;
    this.col = 0;
    this.lookahead = null;
    this.pushed = null;
  }

  // "(while parsing '<input>')": the input as jq quotes it, cut at its first NUL.
  whileParsing() {
    const cut = this.input.indexOf('\0');
    const shown = cut === -1 ? this.input : this.input.slice(0, cut);
    return ` (while parsing ${displayInput(shown)})`;
  }

  fail(message) {
    throw new JqError(`${message} at line ${this.line}, column ${this.col}${this.whileParsing()}`);
  }

  failAtEof(message) {
    throw new JqError(`${message} at EOF at line ${this.line}, column ${this.col}${this.whileParsing()}`);
  }

  // "Expected separator between values" after `token`: "at EOF" when the token is a word that runs to the
  // end of the input, "at line, column" otherwise — a string or a container ends on its closing delimiter.
  failSeparator(token) {
    if (
      (token.type === 'number' || token.type === 'literal') &&
      this.lookahead === null &&
      this.index >= this.chars.length
    ) {
      this.failAtEof('Expected separator between values');
    }
    this.fail('Expected separator between values');
  }

  // The next raw character, advancing the position; null at the end of the input.
  advance() {
    if (this.index >= this.chars.length) return null;
    const ch = this.chars[this.index];
    this.index += 1;
    if (ch === '\n') {
      this.line += 1;
      this.col = 0;
    } else {
      this.col += utf8Length(ch);
    }
    return ch;
  }

  // The next character, read ahead (the column counts it); null at the end of the input.
  peek() {
    if (this.lookahead === null) this.lookahead = this.advance();
    return this.lookahead;
  }

  // The next character, taken; null at the end of the input.
  read() {
    if (this.lookahead !== null) {
      const ch = this.lookahead;
      this.lookahead = null;
      return ch;
    }
    return this.advance();
  }

  skipWs() {
    while (isWhitespace(this.peek())) this.read();
  }

  nextToken() {
    if (this.pushed !== null) {
      const token = this.pushed;
      this.pushed = null;
      return token;
    }
    this.skipWs();
    const ch = this.peek();
    if (ch === null) return { type: 'eof' };
    if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ',' || ch === ':') {
      this.read();
      return { type: ch };
    }
    if (ch === '"') return { type: 'string', value: this.scanString() };
    return this.scanWord();
  }

  unread(token) {
    this.pushed = token;
  }

  // A string's raw content between its quotes, then its decoded value. The raw scan takes a backslash and
  // the character after it together, so an escaped quote never ends the string. The content is decoded after
  // the closing quote, so every content error is reported at the closing quote.
  scanString() {
    this.read(); // the opening quote
    const raw = [];
    for (;;) {
      const ch = this.peek();
      if (ch === null) this.failAtEof('Unfinished string');
      if (ch === '"') {
        this.read(); // the closing quote
        break;
      }
      if (ch === '\\') {
        this.read(); // the backslash
        const next = this.peek();
        if (next === null) this.failAtEof('Unfinished string');
        this.read();
        raw.push('\\', next);
      } else {
        this.read();
        raw.push(ch);
      }
    }
    return this.decodeString(raw, this.line, this.col);
  }

  // The value of a string's raw content (code points), or the first content error in order, reported at
  // the closing quote's line and column. A high surrogate must be followed at once by a low-surrogate escape.
  decodeString(raw, line, col) {
    const at = ` at line ${line}, column ${col}${this.whileParsing()}`;
    const fail = (message) => {
      throw new JqError(`${message}${at}`);
    };
    let out = '';
    let i = 0;
    while (i < raw.length) {
      const ch = raw[i];
      if (ch.codePointAt(0) < 0x20) {
        fail('Invalid string: control characters from U+0000 through U+001F must be escaped');
      }
      if (ch !== '\\') {
        out += ch;
        i += 1;
        continue;
      }
      const esc = raw[i + 1];
      if (SIMPLE_ESCAPES.has(esc)) {
        out += SIMPLE_ESCAPES.get(esc);
        i += 2;
      } else if (esc === 'u') {
        const hex = raw.slice(i + 2, i + 6).join('');
        if (hex.length < 4) fail('Invalid \\uXXXX escape');
        if (!HEX4.test(hex)) fail('Invalid characters in \\uXXXX escape');
        const code = Number.parseInt(hex, 16);
        if (isHighSurrogate(code)) {
          if (raw[i + 6] !== '\\' || raw[i + 7] !== 'u') fail('Invalid \\uXXXX\\uXXXX surrogate pair escape');
          const hex2 = raw.slice(i + 8, i + 12).join('');
          if (hex2.length < 4 || !HEX4.test(hex2)) fail('Invalid \\uXXXX\\uXXXX surrogate pair escape');
          const low = Number.parseInt(hex2, 16);
          if (!isLowSurrogate(low)) fail('Invalid \\uXXXX\\uXXXX surrogate pair escape');
          out += String.fromCharCode(code, low);
          i += 12;
        } else if (isLowSurrogate(code)) {
          out += '�';
          i += 6;
        } else {
          out += String.fromCharCode(code);
          i += 6;
        }
      } else {
        fail('Invalid escape');
      }
    }
    return wellFormed(out);
  }

  // A word: a run of word characters. Its value is the run cut at its first NUL, as a C string is. A word
  // starting in t, f, or "nu" is "Invalid literal"; any other bad word is "Invalid numeric literal"; a word
  // starting in a single quote is "Invalid string literal; expected \", but got '". "at EOF" when the run ends at EOF.
  scanWord() {
    let run = '';
    for (;;) {
      const ch = this.peek();
      if (ch === null || !isWordChar(ch)) break;
      this.read();
      run += ch;
    }
    const cut = run.indexOf('\0');
    const text = cut === -1 ? run : run.slice(0, cut);
    if (text[0] === "'") {
      if (this.peek() === null) this.failAtEof(`Invalid string literal; expected ", but got '`);
      this.fail(`Invalid string literal; expected ", but got '`);
    }
    if (text === 'true') return { type: 'literal', value: true };
    if (text === 'false') return { type: 'literal', value: false };
    if (text === 'null') return { type: 'literal', value: null };
    const number = numberOfWord(text);
    if (number !== undefined) return { type: 'number', value: number };
    const kind =
      text[0] === 't' || text[0] === 'f' || (text[0] === 'n' && text[1] === 'u') ? 'literal' : 'numeric literal';
    if (this.peek() === null) this.failAtEof(`Invalid ${kind}`);
    this.fail(`Invalid ${kind}`);
    return null;
  }

  // A value at container depth `depth`: 0 at the top level, deeper inside an array or object.
  parseValue(depth) {
    const token = this.nextToken();
    if (token.type === 'eof') {
      if (depth === 0) throw new JqError(`Expected JSON value${this.whileParsing()}`);
      this.failAtEof('Unfinished JSON term');
    }
    if (token.type === '{') return this.parseObject(depth);
    if (token.type === '[') return this.parseArray(depth);
    if (token.type === 'string' || token.type === 'number' || token.type === 'literal') return token.value;
    if (token.type === '}') this.fail("Unmatched '}'");
    if (token.type === ']') this.fail("Unmatched ']'");
    if (token.type === ',') this.fail("Expected value before ','");
    if (token.type === ':') this.fail("Expected string key before ':'");
    throw new Error('unreachable token');
  }

  parseArray(depth) {
    const out = [];
    let token = this.nextToken();
    if (token.type === ']') return out;
    if (token.type === 'eof') this.failAtEof('Unfinished JSON term');
    this.unread(token);
    out.push(this.parseValue(depth + 1));
    for (;;) {
      token = this.nextToken();
      if (token.type === ']') return out;
      if (token.type === 'eof') this.failAtEof('Unfinished JSON term');
      if (token.type === ',') {
        const next = this.nextToken();
        if (next.type === ']') this.fail('Expected another array element');
        if (next.type === 'eof') this.failAtEof('Unfinished JSON term');
        this.unread(next);
        out.push(this.parseValue(depth + 1));
        continue;
      }
      if (token.type === '}') this.fail('Objects must consist of key:value pairs');
      if (token.type === ':') this.fail("':' not as part of an object");
      this.failSeparator(token);
    }
  }

  parseObject(depth) {
    const out = newObject();
    let token = this.nextToken();
    if (token.type === '}') return out;
    if (token.type === 'eof') this.failAtEof('Unfinished JSON term');
    this.unread(token);
    for (;;) {
      const key = this.parseValue(depth + 1);
      token = this.nextToken();
      if (token.type === ':') {
        if (typeof key !== 'string') this.fail('Object keys must be strings');
        out[key] = this.parseValue(depth + 1);
      } else if (token.type === 'eof') {
        this.failAtEof('Unfinished JSON term');
      } else if (token.type === '}') {
        this.fail('Objects must consist of key:value pairs');
      } else if (token.type === ',') {
        this.fail('Objects must consist of key:value pairs');
      } else if (token.type === ']') {
        this.fail("Unmatched ']'");
      } else {
        this.failSeparator(token);
      }
      token = this.nextToken();
      if (token.type === '}') return out;
      if (token.type === 'eof') this.failAtEof('Unfinished JSON term');
      if (token.type === ',') {
        const next = this.nextToken();
        if (next.type === '}') this.fail('Expected another key-value pair');
        if (next.type === 'eof') this.failAtEof('Unfinished JSON term');
        this.unread(next);
        continue;
      }
      if (token.type === ']') this.fail("Unmatched ']'");
      if (token.type === ':') this.fail("':' not as part of an object");
      this.failSeparator(token);
    }
  }
}
