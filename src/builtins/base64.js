// L59-base64: the formats @base64, @base64d, @base32 and @base32d, over UTF-8 bytes, with jq's handling of invalid
// input. Its row is in DESIGN.md "Leaves". jq-1.8.2 has no @base32 and no @base32d, so those two raise exactly the
// unknown-format error every unknown format raises (L57); its formats are @base64 and @base64d.
//
//   @base64    the UTF-8 bytes of the input (a non-string input is tostring'd first) as standard base64, padded.
//   @base64d   reads up to the first `=`, accepts missing padding and ignores trailing bits; one leftover character
//              is `trailing base64 byte found`, a character outside the alphabet is `not valid base64 data` (a
//              non-string input is tostring'd first), and invalid UTF-8 in the result is written U+FFFD.
//              jq's replacement is one U+FFFD per sequence: a lead byte plus every continuation byte that follows
//              it (up to the sequence's length) is one replacement, whether the sequence is cut short or its code
//              point is overlong, a surrogate, or past U+10FFFF; a stray continuation byte, and a lead byte that
//              starts no sequence (C0, C1, F5-FF), is one replacement each. A sequence the string ends on is one
//              replacement over every byte left of it (jq's jvp_utf8_next: length > end - in).

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { defineFormat } from '../core/registry.js';
import { renderText } from '../eval/basics.js';
import { utf8Bytes } from './fromjson/text.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const REPLACEMENT = '\uFFFD';

/** The standard base64 of `bytes`, with padding. */
function encodeBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i];
    const second = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const third = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += ALPHABET[first >> 2];
    out += ALPHABET[((first & 0x03) << 4) | (second >> 4)];
    out += i + 1 < bytes.length ? ALPHABET[((second & 0x0f) << 2) | (third >> 6)] : '=';
    out += i + 2 < bytes.length ? ALPHABET[third & 0x3f] : '=';
  }
  return out;
}

/** The value of the base64 digit `ch`, which is in the alphabet. */
function digitValue(ch) {
  return ALPHABET.indexOf(ch);
}

/** The bytes of `text`, a string of base64 digits whose length is not 1 mod 4; trailing bits are ignored. */
function decodeBase64(text) {
  const bytes = [];
  let i = 0;
  for (; i + 4 <= text.length; i += 4) {
    const value = (digitValue(text[i]) << 18) | (digitValue(text[i + 1]) << 12)
      | (digitValue(text[i + 2]) << 6) | digitValue(text[i + 3]);
    bytes.push((value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);
  }
  if (text.length - i === 2) {
    bytes.push((((digitValue(text[i]) << 6) | digitValue(text[i + 1])) >> 4) & 0xff);
  } else if (text.length - i === 3) {
    const value = (digitValue(text[i]) << 12) | (digitValue(text[i + 1]) << 6) | digitValue(text[i + 2]);
    bytes.push((value >> 10) & 0xff, (value >> 2) & 0xff);
  }
  return bytes;
}

/** The continuation bytes after the lead byte of the UTF-8 sequence `lead` starts, or 0 when it starts none. */
function sequenceLength(lead) {
  if (lead >= 0xc2 && lead <= 0xdf) return 1;
  if (lead >= 0xe0 && lead <= 0xef) return 2;
  if (lead >= 0xf0 && lead <= 0xf4) return 3;
  return 0;
}

/** The code point of the `need`-byte sequence at `bytes[i ..]`, its continuations present, or -1 when it is none. */
function sequenceCodePoint(bytes, i, need) {
  let codePoint = bytes[i] & (need === 1 ? 0x1f : need === 2 ? 0x0f : 0x07);
  for (let j = 1; j <= need; j += 1) codePoint = (codePoint << 6) | (bytes[i + j] & 0x3f);
  const lowest = need === 1 ? 0x80 : need === 2 ? 0x800 : 0x10000;
  if (codePoint < lowest || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return -1;
  return codePoint;
}

/** `bytes` as text, each invalid UTF-8 sequence written as one U+FFFD (see the header). */
function utf8Text(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i];
    if (lead < 0x80) {
      out += String.fromCharCode(lead);
      i += 1;
      continue;
    }
    const need = sequenceLength(lead);
    if (need === 0 || i + 1 + need > bytes.length) {
      // No sequence, or the string ends before the sequence does: one replacement over all bytes left of it.
      out += REPLACEMENT;
      i = need === 0 ? i + 1 : bytes.length;
      continue;
    }
    let seen = 0;
    while (seen < need && bytes[i + 1 + seen] >= 0x80 && bytes[i + 1 + seen] <= 0xbf) seen += 1;
    if (seen < need) {
      out += REPLACEMENT;
      i += 1 + seen;
      continue;
    }
    const codePoint = sequenceCodePoint(bytes, i, need);
    out += codePoint < 0 ? REPLACEMENT : String.fromCodePoint(codePoint);
    i += 1 + need;
  }
  return out;
}

function formatBase64(value) {
  return encodeBase64(utf8Bytes(renderText(value)));
}

function formatBase64d(value) {
  const text = renderText(value);
  const cut = text.split('=', 1)[0];
  for (const ch of cut) {
    if (ALPHABET.indexOf(ch) < 0) throw new JqError(`string (${dumpTrunc(text)}) is not valid base64 data`);
  }
  if (cut.length % 4 === 1) throw new JqError(`string (${dumpTrunc(text)}) trailing base64 byte found`);
  return utf8Text(decodeBase64(cut));
}

function formatBase32() {
  throw new JqError('base32 is not a valid format');
}

function formatBase32d() {
  throw new JqError('base32d is not a valid format');
}

defineFormat('base64', formatBase64);
defineFormat('base64d', formatBase64d);
defineFormat('base32', formatBase32);
defineFormat('base32d', formatBase32d);
