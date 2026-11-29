// L49-fromjson: fromjson, jq's JSON text parser (jv_parse): nan and NaN accepted, jq's own error messages with
// byte-based line and column, a depth limit of 10000 open containers. Its row is in DESIGN.md "Leaves".

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { newObject } from '../core/value.js';

const MAX_DEPTH = 10000;
const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const SPECIAL_TEXT = /^([+-]?)(?:inf(?:inity)?|s?nan0*)$/i;
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

function utf8Size(ch) {
  const c = ch.codePointAt(0);
  if (c < 0x80) return 1;
  if (c < 0x800) return 2;
  return c < 0x10000 ? 3 : 4;
}

function isDelimiter(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '[' || ch === ']' || ch === '{' || ch === '}' || ch === ',' || ch === ':' || ch === '"';
}

class Parser {
  constructor(text) {
    this.chars = [...text];
    this.n = this.chars.length;
    this.i = 0;
    const nul = text.indexOf('\0');
    this.shown = nul === -1 ? text : text.slice(0, nul);
    // lineAt[k] / colAt[k]: the line and byte column after consuming the first k code points (a leading BOM
    // counts for nothing, as jq skips it before counting).
    this.lineAt = [1];
    this.colAt = [0];
    for (let k = 0; k < this.n; k++) {
      const ch = this.chars[k];
      if (k === 0 && ch === '\uFEFF') { // U+FEFF, a leading byte order mark
        this.lineAt.push(1);
        this.colAt.push(0);
      } else if (ch === '\n') {
        this.lineAt.push(this.lineAt[k] + 1);
        this.colAt.push(0);
      } else {
        this.lineAt.push(this.lineAt[k]);
        this.colAt.push(this.colAt[k] + utf8Size(ch));
      }
    }
    if (this.n > 0 && this.chars[0] === '\uFEFF') this.i = 1; // skip a leading U+FEFF
  }

  fail(message, at, eof = false) {
    const where = eof ? ' at EOF' : '';
    throw new JqError(`${message}${where} at line ${this.lineAt[at]}, column ${this.colAt[at]} (while parsing '${this.shown}')`);
  }

  failBare(message) {
    throw new JqError(`${message} (while parsing '${this.shown}')`);
  }

  skipWs() {
    while (this.i < this.n) {
      const ch = this.chars[this.i];
      if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') break;
      this.i += 1;
    }
  }

  // The next token: {type} for punctuation and EOF, {type:'value', value} for a scalar; `end` is the index
  // whose line/column an error about this token reports.
  token() {
    this.skipWs();
    if (this.i >= this.n) return { type: 'eof', end: this.n };
    const ch = this.chars[this.i];
    if (ch === '[' || ch === ']' || ch === '{' || ch === '}' || ch === ',' || ch === ':') {
      this.i += 1;
      return { type: ch, end: this.i };
    }
    if (ch === '"') return this.stringToken();
    return this.literalToken();
  }

  stringToken() {
    const start = this.i;
    this.i += 1;
    let closed = false;
    while (this.i < this.n) {
      const ch = this.chars[this.i];
      if (ch === '\\') {
        this.i += 2;
        continue;
      }
      this.i += 1;
      if (ch === '"') {
        closed = true;
        break;
      }
    }
    if (!closed) this.fail('Unfinished string', this.n, true);
    const end = this.i;
    const value = this.unescape(this.chars.slice(start + 1, end - 1), end);
    return { type: 'value', value, end };
  }

  hex4(content, at, end) {
    if (at + 4 > content.length) this.fail('Invalid \\uXXXX escape', end);
    let cp = 0;
    for (let k = 0; k < 4; k++) {
      const digit = parseInt(content[at + k], 16);
      if (Number.isNaN(digit)) this.fail('Invalid characters in \\uXXXX escape', end);
      cp = cp * 16 + digit;
    }
    return cp;
  }

  unescape(content, end) {
    let out = '';
    let i = 0;
    while (i < content.length) {
      const ch = content[i];
      if (ch === '\\') {
        const esc = content[i + 1];
        if (esc === 'u') {
          const cp = this.hex4(content, i + 2, end);
          if (cp >= 0xd800 && cp <= 0xdbff) {
            const pair = content[i + 6] === '\\' && content[i + 7] === 'u' ? this.tryHex4(content, i + 8) : -1;
            if (pair < 0xdc00 || pair > 0xdfff) this.fail('Invalid \\uXXXX\\uXXXX surrogate pair escape', end);
            out += String.fromCodePoint(0x10000 + ((cp - 0xd800) << 10) + (pair - 0xdc00));
            i += 12;
          } else {
            out += cp >= 0xdc00 && cp <= 0xdfff ? '\uFFFD' : String.fromCodePoint(cp); // a lone low surrogate reads as U+FFFD
            i += 6;
          }
        } else if (Object.hasOwn(ESCAPES, esc)) {
          out += ESCAPES[esc];
          i += 2;
        } else {
          this.fail('Invalid escape', end);
        }
      } else if (ch.codePointAt(0) < 0x20) {
        this.fail('Invalid string: control characters from U+0000 through U+001F must be escaped', end);
      } else {
        out += ch;
        i += 1;
      }
    }
    return out;
  }

  // The value of the 4 hex digits at `at`, or -1 when they are not there or not hex (a surrogate pair's tail).
  tryHex4(content, at) {
    if (at + 4 > content.length) return -1;
    let cp = 0;
    for (let k = 0; k < 4; k++) {
      const digit = parseInt(content[at + k], 16);
      if (Number.isNaN(digit)) return -1;
      cp = cp * 16 + digit;
    }
    return cp;
  }

  literalToken() {
    const start = this.i;
    while (this.i < this.n && !isDelimiter(this.chars[this.i])) this.i += 1;
    const atEof = this.i >= this.n;
    const end = atEof ? this.n : this.i + 1;
    const text = this.chars.slice(start, this.i).join('');
    if (text.startsWith("'")) this.fail('Invalid string literal; expected ", but got \'', end, atEof);
    if (text === 'true') return { type: 'value', value: true, end };
    if (text === 'false') return { type: 'value', value: false, end };
    if (text === 'null') return { type: 'value', value: null, end };
    if (text[0] === 't' || text[0] === 'f' || (text[0] === 'n' && text[1] === 'u')) this.fail('Invalid literal', end, atEof);
    const nul = text.indexOf('\0');
    const view = nul === -1 ? text : text.slice(0, nul);
    if (NUMBER_TEXT.test(view)) return { type: 'value', value: Number(view), end };
    const special = SPECIAL_TEXT.exec(view);
    if (special !== null) {
      const value = /nan/i.test(view) ? NaN : special[1] === '-' ? -Infinity : Infinity;
      return { type: 'value', value, end };
    }
    this.fail('Invalid numeric literal', end, atEof);
    return null;
  }
}

function parse(text) {
  const p = new Parser(text);
  const stack = [];
  let result;
  let count = 0;

  const top = () => stack[stack.length - 1];

  function deliver(value, end) {
    const frame = top();
    if (frame === undefined) {
      count += 1;
      if (count > 1) p.failBare('Unexpected extra JSON values');
      result = value;
      return;
    }
    if (frame.kind === 'array') {
      if (frame.state === 'sep') p.fail('Expected separator between values', end);
      frame.items.push(value);
      frame.state = 'sep';
      return;
    }
    if (frame.state === 'first' || frame.state === 'key') {
      frame.key = value;
      frame.state = 'colon';
    } else if (frame.state === 'value') {
      frame.obj[frame.key] = value;
      frame.state = 'sep';
    } else {
      p.fail('Expected separator between values', end);
    }
  }

  function open(kind, end) {
    const frame = top();
    if (frame !== undefined && (frame.state === 'sep' || frame.state === 'colon')) {
      p.fail('Expected separator between values', end);
    }
    if (stack.length >= MAX_DEPTH) p.fail('Exceeds depth limit for parsing', end);
    if (kind === 'array') stack.push({ kind, state: 'first', items: [] });
    else stack.push({ kind, state: 'first', obj: newObject(), key: null });
  }

  function closeArray(end) {
    const frame = top();
    if (frame === undefined || frame.kind !== 'array') p.fail("Unmatched ']'", end);
    if (frame.state === 'value') p.fail('Expected another array element', end);
    stack.pop();
    deliver(frame.items, end);
  }

  function closeObject(end) {
    const frame = top();
    if (frame !== undefined && frame.kind === 'object') {
      if (frame.state === 'key') p.fail('Expected another key-value pair', end);
      if (frame.state === 'colon') p.fail('Objects must consist of key:value pairs', end);
      if (frame.state === 'value') p.fail("Unmatched '}'", end);
      stack.pop();
      deliver(frame.obj, end);
    } else if (frame !== undefined && frame.kind === 'array' && frame.state === 'sep') {
      p.fail('Objects must consist of key:value pairs', end);
    } else {
      p.fail("Unmatched '}'", end);
    }
  }

  function comma(end) {
    const frame = top();
    if (frame !== undefined && frame.kind === 'array' && frame.state === 'sep') frame.state = 'value';
    else if (frame !== undefined && frame.kind === 'object' && frame.state === 'sep') frame.state = 'key';
    else if (frame !== undefined && frame.kind === 'object' && frame.state === 'colon') p.fail('Objects must consist of key:value pairs', end);
    else p.fail("Expected value before ','", end);
  }

  function colon(end) {
    const frame = top();
    if (frame !== undefined && frame.kind === 'object' && frame.state === 'colon') {
      if (typeof frame.key !== 'string') p.fail('Object keys must be strings', end);
      frame.state = 'value';
    } else if (frame !== undefined && frame.state === 'sep') {
      p.fail("':' not as part of an object", end);
    } else {
      p.fail("Expected string key before ':'", end);
    }
  }

  for (;;) {
    const tok = p.token();
    if (tok.type === 'eof') {
      if (stack.length > 0) p.fail('Unfinished JSON term', tok.end, true);
      if (count === 0) p.failBare('Expected JSON value');
      return result;
    }
    if (tok.type === 'value') deliver(tok.value, tok.end);
    else if (tok.type === '[') open('array', tok.end);
    else if (tok.type === '{') open('object', tok.end);
    else if (tok.type === ']') closeArray(tok.end);
    else if (tok.type === '}') closeObject(tok.end);
    else if (tok.type === ',') comma(tok.end);
    else colon(tok.end);
  }
}

function fromjson(input) {
  if (typeof input !== 'string') throw typeError(input, 'only strings can be parsed');
  return parse(input);
}

defineBuiltin({ name: 'fromjson', arity: 0, fn: fromjson });
