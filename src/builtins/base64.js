// L59-base64: the formats @base64, @base64d, @base32 and @base32d, over UTF-8 bytes, with jq's handling of invalid
// input. Its row is in DESIGN.md "Leaves", after jq-1.8.2's f_format (src/builtin.c) and jvp_utf8_next
// (src/jv_unicode.c), MIT licence.
//
// @base64 is the base64 of the UTF-8 bytes of tostring(.) (renderText), padding included; @base64d reads up to the
// first `=`, accepts missing padding and ignores trailing bits, and writes U+FFFD for invalid UTF-8 in the result.
// jq-1.8.2 has no @base32 and no @base32d, so those two are registered as formats that raise exactly jq's
// unknown-format error, as L57's applyFormat does for a name it never heard of.

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineFormat } from '../core/registry.js';
import { renderText } from '../eval/basics.js';

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_VALUE = new Map([...BASE64_ALPHABET].map((ch, i) => [ch, i]));

/** The UTF-8 bytes of `text` (a lone surrogate, which jq's input never holds, reads as U+FFFD). */
function encodeUtf8(text) {
  const bytes = [];
  for (const ch of text) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return bytes;
}

/** The base64 text of `bytes`, with `=` padding. */
function encodeBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triple >> 18) & 0x3f];
    out += BASE64_ALPHABET[(triple >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_ALPHABET[triple & 0x3f] : '=';
  }
  return out;
}

// jvp_utf8_next's coding lengths: 1 for ASCII, 2/3/4 for a lead, 0 for a byte that can never start a sequence
// (a continuation, C0, C1, F5-FF). The first code point a sequence of that length may hold.
const UTF8_LENGTH = new Array(256).fill(0);
for (let b = 0x00; b <= 0x7f; b++) UTF8_LENGTH[b] = 1;
for (let b = 0xc2; b <= 0xdf; b++) UTF8_LENGTH[b] = 2;
for (let b = 0xe0; b <= 0xef; b++) UTF8_LENGTH[b] = 3;
for (let b = 0xf0; b <= 0xf4; b++) UTF8_LENGTH[b] = 4;
const UTF8_BITS = { 2: 0x1f, 3: 0x0f, 4: 0x07 };
const UTF8_FIRST = { 2: 0x80, 3: 0x800, 4: 0x10000 };

/**
 * The string of `bytes` as jq reads one: jvp_utf8_next, one code point at a time, an invalid sequence — a bad
 * lead, a run cut short by the end or by a byte that is no continuation, an overlong form, a surrogate, a code
 * point past U+10FFFF — written as one U+FFFD for the bytes the sequence took (a truncated run at the end takes
 * the bytes that are left).
 */
function decodeUtf8(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const first = bytes[i];
    let length = UTF8_LENGTH[first];
    if (length === 1) {
      out += String.fromCodePoint(first);
      i += 1;
      continue;
    }
    if (length === 0) {
      out += '\uFFFD';
      i += 1;
      continue;
    }
    if (length > bytes.length - i) {
      out += '\uFFFD';
      i = bytes.length;
      continue;
    }
    let codepoint = first & UTF8_BITS[length];
    let valid = true;
    for (let k = 1; k < length; k++) {
      const ch = bytes[i + k];
      if ((ch & 0xc0) !== 0x80) {
        // Not a continuation byte: the sequence ends here, at the bytes taken so far.
        length = k;
        valid = false;
        break;
      }
      codepoint = (codepoint << 6) | (ch & 0x3f);
    }
    if (valid && (codepoint < UTF8_FIRST[length] || (codepoint >= 0xd800 && codepoint <= 0xdfff) || codepoint > 0x10ffff)) {
      valid = false;
    }
    out += valid ? String.fromCodePoint(codepoint) : '\uFFFD';
    i += length;
  }
  return out;
}

/**
 * The bytes of `text` read as base64 up to its first `=`, missing padding accepted, trailing bits ignored; a
 * character outside the alphabet, or one leftover character, raises jq's error on the whole text.
 */
function decodeBase64(text) {
  const data = text.split('=', 1)[0];
  for (const ch of data) {
    if (!BASE64_VALUE.has(ch)) throw typeError(text, 'is not valid base64 data');
  }
  if (data.length % 4 === 1) throw typeError(text, 'trailing base64 byte found');
  const bytes = [];
  for (let i = 0; i < data.length; i += 4) {
    const v0 = BASE64_VALUE.get(data[i]);
    const v1 = BASE64_VALUE.get(data[i + 1]);
    if (i + 2 >= data.length) {
      bytes.push(((v0 << 6) | v1) >> 4);
    } else {
      const v2 = BASE64_VALUE.get(data[i + 2]);
      if (i + 3 >= data.length) {
        const value = (v0 << 12) | (v1 << 6) | v2;
        bytes.push((value >> 10) & 0xff, (value >> 2) & 0xff);
      } else {
        const value = (v0 << 18) | (v1 << 12) | (v2 << 6) | BASE64_VALUE.get(data[i + 3]);
        bytes.push((value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
      }
    }
  }
  return bytes;
}

function formatBase64(value) {
  return encodeBase64(encodeUtf8(renderText(value)));
}

function formatBase64d(value) {
  return decodeUtf8(decodeBase64(renderText(value)));
}

defineFormat('base64', formatBase64);
defineFormat('base64d', formatBase64d);
defineFormat('base32', () => {
  throw new JqError('base32 is not a valid format');
});
defineFormat('base32d', () => {
  throw new JqError('base32d is not a valid format');
});
