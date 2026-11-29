// L57-formats: `@name`, `@name "...\(e)..."`, the builtin format(f), and the formats @text, @json, @html, @uri and
// @urid (DESIGN.md "Leaves"). A bare @name formats its input; before a string it wraps each interpolation in
// Pipe(e, Format), so the template renders the formatted text. A format no leaf registered, and a format(f) whose
// argument is not a string naming one, is a runtime error, never a compile error.

import { dump, dumpTrunc } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineBuiltin, defineFormat, defineNode, defineSyntax, formatOf } from '../core/registry.js';
import { parseTemplate, renderText } from './basics.js';

/** The text of `value` with jq's five HTML characters escaped. */
function escapeHtml(text) {
  let out = '';
  for (const ch of text) {
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else if (ch === "'") out += '&apos;';
    else out += ch;
  }
  return out;
}

/** Whether `byte` is one of RFC 3986's unreserved characters, which @uri leaves alone. */
function isUnreserved(byte) {
  return (
    (byte >= 0x30 && byte <= 0x39) ||
    (byte >= 0x41 && byte <= 0x5a) ||
    (byte >= 0x61 && byte <= 0x7a) ||
    byte === 0x2d ||
    byte === 0x5f ||
    byte === 0x2e ||
    byte === 0x7e
  );
}

/** The UTF-8 bytes of the code point `cp`. */
function utf8Bytes(cp) {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
}

/** The hex digit `ch` stands for, or -1. */
function hexValue(ch) {
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 0x30;
  if (ch >= 'a' && ch <= 'f') return ch.charCodeAt(0) - 0x61 + 10;
  if (ch >= 'A' && ch <= 'F') return ch.charCodeAt(0) - 0x41 + 10;
  return -1;
}

/** `text` with every byte but the unreserved ones as %XX in upper-case hex. */
function percentEncode(text) {
  let out = '';
  for (const ch of text) {
    for (const byte of utf8Bytes(ch.codePointAt(0))) {
      out += isUnreserved(byte) ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
    }
  }
  return out;
}

/** `bytes` read as UTF-8, or null when a byte sequence is not valid UTF-8. */
function utf8DecodeStrict(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
      i += 1;
      continue;
    }
    let cp;
    let need;
    if (b >= 0xc2 && b <= 0xdf) {
      cp = b & 0x1f;
      need = 1;
    } else if (b >= 0xe0 && b <= 0xef) {
      cp = b & 0x0f;
      need = 2;
    } else if (b >= 0xf0 && b <= 0xf4) {
      cp = b & 0x07;
      need = 3;
    } else {
      return null;
    }
    if (i + need >= bytes.length) return null;
    for (let j = 1; j <= need; j += 1) {
      const c = bytes[i + j];
      if (c < 0x80 || c > 0xbf) return null;
      cp = (cp << 6) | (c & 0x3f);
    }
    const min = need === 1 ? 0x80 : need === 2 ? 0x800 : 0x10000;
    if (cp < min || (cp >= 0xd800 && cp <= 0xdfff) || cp > 0x10ffff) return null;
    out += String.fromCodePoint(cp);
    i += need + 1;
  }
  return out;
}

/** `text` with each %XX as its byte, the bytes read as UTF-8. A % that is not two hex digits, and a byte sequence
 * that is not valid UTF-8, are jq's error for the string. */
function percentDecode(text) {
  const bytes = [];
  for (let i = 0; i < text.length; ) {
    if (text[i] !== '%') {
      const cp = text.codePointAt(i);
      bytes.push(...utf8Bytes(cp));
      i += cp > 0xffff ? 2 : 1;
      continue;
    }
    const hi = hexValue(text[i + 1] ?? '');
    const lo = hexValue(text[i + 2] ?? '');
    if (hi < 0 || lo < 0) throw new JqError(`string (${dumpTrunc(text)}) is not a valid uri encoding`);
    bytes.push((hi << 4) | lo);
    i += 3;
  }
  const decoded = utf8DecodeStrict(bytes);
  if (decoded === null) throw new JqError(`string (${dumpTrunc(text)}) is not a valid uri encoding`);
  return decoded;
}

/** The function of the format `name`, or a thrown JqError when no leaf registered it. */
function resolveFormat(name) {
  const fn = formatOf(name);
  if (fn === undefined) throw new JqError(`${name} is not a valid format`);
  return fn;
}

defineSyntax('prefix', 'format', (p, token) => {
  const name = token.value;
  if (p.peek().type === 'string') {
    const stringToken = p.next();
    return parseTemplate(p, stringToken, (node) => ({ kind: 'Pipe', left: node, right: { kind: 'Format', name } }));
  }
  return { kind: 'Format', name };
});

defineNode('Format', (node, input) => [resolveFormat(node.name)(input)]);

defineBuiltin({
  name: 'format',
  arity: 1,
  gen: function* (input, args, _env) {
    const closure = args[0];
    for (const name of evaluate(closure.node, input, closure.env)) {
      if (typeof name !== 'string') throw new JqError(`${describe(name)} is not a valid format`);
      yield resolveFormat(name)(input);
    }
  },
});

defineFormat('text', renderText);
defineFormat('json', dump);
defineFormat('html', (value) => escapeHtml(renderText(value)));
defineFormat('uri', (value) => percentEncode(renderText(value)));
defineFormat('urid', (value) => percentDecode(renderText(value)));
