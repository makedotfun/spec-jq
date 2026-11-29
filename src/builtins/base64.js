// L59-base64: jq's base64 formats use the standard alphabet over UTF-8 bytes.
import { typeError } from '../core/messages.js';
import { defineFormat } from '../core/registry.js';
import { renderText } from '../eval/basics.js';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Bytes(text) {
  const bytes = [];
  for (const ch of text) {
    let point = ch.codePointAt(0);
    if (point >= 0xd800 && point <= 0xdfff) point = 0xfffd;
    if (point < 0x80) bytes.push(point);
    else if (point < 0x800) bytes.push(0xc0 | (point >> 6), 0x80 | (point & 63));
    else if (point < 0x10000) bytes.push(0xe0 | (point >> 12), 0x80 | ((point >> 6) & 63), 0x80 | (point & 63));
    else bytes.push(0xf0 | (point >> 18), 0x80 | ((point >> 12) & 63), 0x80 | ((point >> 6) & 63), 0x80 | (point & 63));
  }
  return bytes;
}

function encode(value) {
  const bytes = utf8Bytes(renderText(value));
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    text += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)];
    text += i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=';
    text += i + 2 < bytes.length ? alphabet[c & 63] : '=';
  }
  return text;
}

function utf8Width(lead) {
  if (lead >= 0xc2 && lead <= 0xdf) return 2;
  if (lead >= 0xe0 && lead <= 0xef) return 3;
  if (lead >= 0xf0 && lead <= 0xf4) return 4;
  return 0;
}

function codePointAt(bytes, start, width) {
  let point = bytes[start] & (0x7f >> width);
  let end = start + 1;
  if (start + width > bytes.length) return [0xfffd, bytes.length];
  for (; end < start + width; end += 1) {
    const byte = bytes[end];
    if ((byte & 0xc0) !== 0x80) return [0xfffd, end];
    point = (point << 6) | (byte & 63);
  }
  const minimum = [0, 0, 0x80, 0x800, 0x10000][width];
  if (point < minimum || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) point = 0xfffd;
  return [point, end];
}

function utf8Text(bytes) {
  let text = '';
  let i = 0;
  while (i < bytes.length) {
    const lead = bytes[i];
    const width = utf8Width(lead);
    if (width === 0) {
      text += String.fromCharCode(lead < 0x80 ? lead : 0xfffd);
      i += 1;
    } else {
      const [point, end] = codePointAt(bytes, i, width);
      text += String.fromCodePoint(point);
      i = end;
    }
  }
  return text;
}

function decode(value) {
  const text = renderText(value);
  const bytes = [];
  let code = 0;
  let count = 0;
  // jq stops at the first padding marker and accepts unpadded groups of two or three symbols.
  for (const ch of text) {
    if (ch === '=') break;
    const sextet = alphabet.indexOf(ch);
    if (sextet < 0) throw typeError(text, 'is not valid base64 data');
    code = ((code << 6) | sextet) & 0xffff;
    count += 1;
    const bits = (count * 6) % 8;
    if (count % 4 !== 1) bytes.push((code >> bits) & 255);
  }
  if (count % 4 === 1) throw typeError(text, 'trailing base64 byte found');
  return utf8Text(bytes);
}

defineFormat('base64', encode);
defineFormat('base64d', decode);
// jq 1.8.2 does not register base32 formats; the shared dispatcher reports unknown names.
