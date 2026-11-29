// L57-formats: `@name`, `@name "...\(e)..."`, the builtin format(f), and the formats @text, @json, @html, @uri and
// @urid. Its row is in DESIGN.md "Leaves".
//
// A bare `@name` is a Format node, which applies the format the registry holds under that name to its input. A
// `@name` followed by a string is that string as a Template whose interpolations are each piped through the same
// Format node, so the string's own text is never escaped and every interpolated value is. The builtin format(f)
// takes the name as a value: a string names a format, anything else is jq's `... is not a valid format` error, and
// an unknown name is that error too — raised when the format runs, never at compile time, so `empty | @foo` is no
// error at all. The other formats of the family live with their own leaves (@csv @tsv @sh in L58, @base64 and its
// kin in L59); this leaf's five are:
//
//   text   the value as interpolation writes it: a string as it is, anything else as its JSON text
//   json   the value's JSON text, strings quoted
//   html   the text form, with & < > ' " replaced by their entity equivalents
//   uri    the text form, percent-encoded: every byte of its UTF-8 but the unreserved characters, as %XX
//   urid   the inverse of uri: %XX sequences become bytes, and the bytes must be well-formed UTF-8 (no overlong
//          forms, no surrogates, nothing past U+10FFFF), else `<string> is not a valid uri encoding`

import { parseTemplate, renderText } from './basics.js';
import { dump } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin, defineFormat, defineNode, defineSyntax, formatOf } from '../core/registry.js';

/** The string of format `name` for `value`; an unknown name is jq's runtime error, for the node and format(f). */
function applyFormat(name, value) {
  const fn = formatOf(name);
  if (fn === undefined) throw new JqError(`${name} is not a valid format`);
  return fn(value);
}

/** format(f): f is a value — a string names the format, anything else is described in jq's error. */
function formatBuiltin(input, fmt) {
  if (typeof fmt !== 'string') throw typeError(fmt, 'is not a valid format');
  return applyFormat(fmt, input);
}

/** The parse of a `format` token: a Format node, or the following string as a Template wrapped in it. */
function parseFormat(p, token) {
  const node = { kind: 'Format', name: token.value };
  const string = p.accept('string');
  if (string === null) return node;
  return parseTemplate(p, string, (inner) => ({ kind: 'Pipe', left: inner, right: node }));
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' };

/** @html: jq's entity escaping of the value's text form. */
function formatHtml(value) {
  return renderText(value).replace(/[&<>'"]/g, (ch) => HTML_ESCAPES[ch]);
}

/** The bytes of `text` in UTF-8, one code point at a time (jq strings are well-formed, so no lone surrogates). */
function utf8Bytes(text) {
  const bytes = [];
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c < 0x10000) {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    } else {
      bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return bytes;
}

const UNRESERVED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~';

/** @uri: jq's percent-encoding of the value's text form: unreserved bytes as they are, every other byte %XX. */
function formatUri(value) {
  let out = '';
  for (const byte of utf8Bytes(renderText(value))) {
    const ch = String.fromCharCode(byte);
    out += byte < 0x80 && UNRESERVED.includes(ch) ? ch : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

/** The value of a hex digit, or -1 when `ch` is none. */
function hexDigit(ch) {
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 0x30;
  if (ch >= 'a' && ch <= 'f') return ch.charCodeAt(0) - 0x57;
  if (ch >= 'A' && ch <= 'F') return ch.charCodeAt(0) - 0x37;
  return -1;
}

/**
 * The bytes @urid reads in `text`: each %XX one byte, every other character its UTF-8 bytes. Null when a `%` is
 * not followed by two hex digits.
 */
function uriBytes(text) {
  const bytes = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '%') {
      const ch = String.fromCodePoint(text.codePointAt(i));
      bytes.push(...utf8Bytes(ch));
      i += ch.length;
      continue;
    }
    const high = hexDigit(text[i + 1] ?? '');
    const low = hexDigit(text[i + 2] ?? '');
    if (high < 0 || low < 0) return null;
    bytes.push((high << 4) | low);
    i += 3;
  }
  return bytes;
}

/**
 * The string of `bytes` read as UTF-8, strictly as jq reads it: a lead byte in C0..C1, a stray continuation byte,
 * a truncated or overlong sequence, a surrogate or a point past U+10FFFF all make it null, not a string.
 */
function utf8Decode(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i];
    if (lead < 0x80) {
      out += String.fromCharCode(lead);
      i += 1;
      continue;
    }
    let point;
    let extra;
    let minimum;
    if (lead >= 0xc2 && lead <= 0xdf) {
      point = lead & 0x1f;
      extra = 1;
      minimum = 0x80;
    } else if (lead >= 0xe0 && lead <= 0xef) {
      point = lead & 0x0f;
      extra = 2;
      minimum = 0x800;
    } else if (lead >= 0xf0 && lead <= 0xf4) {
      point = lead & 0x07;
      extra = 3;
      minimum = 0x10000;
    } else {
      return null;
    }
    if (i + extra >= bytes.length) return null;
    for (let j = 1; j <= extra; j += 1) {
      const next = bytes[i + j];
      if (next < 0x80 || next > 0xbf) return null;
      point = (point << 6) | (next & 0x3f);
    }
    if (point < minimum || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return null;
    out += String.fromCodePoint(point);
    i += extra + 1;
  }
  return out;
}

/** @urid: the inverse of @uri over the value's text form; anything malformed is jq's uri-encoding error. */
function formatUrid(value) {
  const text = renderText(value);
  const bytes = uriBytes(text);
  const decoded = bytes === null ? null : utf8Decode(bytes);
  if (decoded === null) throw typeError(text, 'is not a valid uri encoding');
  return decoded;
}

defineSyntax('prefix', 'format', parseFormat);
// A generator, not a value returned at once: the error of an unknown format must surface as the node is
// iterated, where a surrounding `try` can catch it, never as evaluate() is called.
defineNode('Format', function* evaluateFormat(node, input) {
  yield applyFormat(node.name, input);
});
defineBuiltin({ name: 'format', arity: 1, fn: formatBuiltin });
defineFormat('text', renderText);
defineFormat('json', dump);
defineFormat('html', formatHtml);
defineFormat('uri', formatUri);
defineFormat('urid', formatUrid);
