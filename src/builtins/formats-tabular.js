// L58-formats-tabular: the formats @csv, @tsv and @sh (DESIGN.md "Leaves" and "Wave 3: what jq-1.8.2 answers"),
// after jq-1.8.2's f_format (src/builtin.c), MIT licence.
//
// @csv and @tsv take an array and write one row, fields joined by ',' and '\t'. @sh writes one string quoted, or
// each element of an array quoted and joined by ' '. A field that is not a string is written bare: a number in
// tabular style, true/false as themselves, null and NaN empty in a row and `null` under @sh. Only a string is
// quoted; an array or object where a field belongs raises, as does a row that is not an array.
//
// Quoting, probed from the jq-1.8.2 binary: @csv wraps a string in `"`, doubling a `"` inside, and writes NUL as
// `\0`; anything else, control bytes included, stays as it is. @tsv escapes `\`, tab, newline, carriage return and
// NUL (`\\`, `\t`, `\n`, `\r`, `\0`) and leaves the rest raw. @sh wraps a string in `'`, writing a `'` inside as
// `'\''` and NUL as `\0`, the rest raw. A number is written as jq writes a literal number: the shortest digits,
// plain while the point sits in range, else `d.ddde±XX` with an upper-case E and no zero padding (1e17 as `1E+17`,
// 1e-5 as `0.00001`); a computed infinity keeps formatNumber's largest-double text.

import { formatNumber } from '../core/dump.js';
import { typeError } from '../core/messages.js';
import { defineFormat } from '../core/registry.js';

/** jq's text of a finite number in a tabular format, from formatNumber's shortest digits: plain while the decimal
 *  point is in range (adjusted exponent -6 or above, point at most 15 past the last digit), else scientific with
 *  an upper-case E and no zero padding. NaN and the infinities keep formatNumber's text, as jq's computed numbers
 *  do (`null`, the largest double). */
export function tabularNumber(value) {
  const text = formatNumber(value);
  if (!Number.isFinite(value) || !text.includes('e')) return text;
  const [mantissa, exponent] = text.split('e');
  const negative = mantissa.startsWith('-');
  const digits = mantissa.replace('-', '').replace('.', '');
  const point = Number(exponent) + 1;
  if (point - 1 < -6 || point > digits.length + 15) {
    const mant = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    return `${negative ? '-' : ''}${mant}E${point - 1 < 0 ? '-' : '+'}${Math.abs(point - 1)}`;
  }
  if (point <= 0) return `${negative ? '-' : ''}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return `${negative ? '-' : ''}${digits}${'0'.repeat(point - digits.length)}`;
  return `${negative ? '-' : ''}${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** The text of a scalar that is not a string: null and NaN as `empty`, a number in tabular style, true/false
 *  bare. Returns undefined for a string, an array or an object. */
function scalarText(value, empty) {
  if (value === null || (typeof value === 'number' && Number.isNaN(value))) return empty;
  if (typeof value === 'number') return tabularNumber(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return undefined;
}

/** One @csv field: a string quoted, `"` doubled and NUL as `\0`; anything else through scalarText. */
function csvField(value) {
  const scalar = scalarText(value, '');
  if (scalar !== undefined) return scalar;
  if (typeof value === 'string') return `"${value.replace(/"/g, '""').replace(/\0/g, '\\0')}"`;
  throw typeError(value, 'is not valid in a csv row');
}

/** One @tsv field: a string with `\`, tab, newline, carriage return and NUL escaped; anything else as @csv. */
function tsvField(value) {
  const scalar = scalarText(value, '');
  if (scalar !== undefined) return scalar;
  if (typeof value === 'string') {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/\t/g, '\\t')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\0/g, '\\0');
  }
  throw typeError(value, 'is not valid in a csv row');
}

/** One @sh word: a string single-quoted, `'` as `'\''` and NUL as `\0`; null and NaN as `null`. */
function shWord(value) {
  const scalar = scalarText(value, 'null');
  if (scalar !== undefined) return scalar;
  if (typeof value === 'string') return `'${value.replace(/'/g, "'\\''").replace(/\0/g, '\\0')}'`;
  throw typeError(value, 'can not be escaped for shell');
}

/** @csv: one row of an array, fields joined by ','. */
export function formatCsv(value) {
  if (!Array.isArray(value)) throw typeError(value, 'cannot be csv-formatted, only array');
  return value.map(csvField).join(',');
}

/** @tsv: one row of an array, fields joined by a tab. */
export function formatTsv(value) {
  if (!Array.isArray(value)) throw typeError(value, 'cannot be tsv-formatted, only array');
  return value.map(tsvField).join('\t');
}

/** @sh: one string quoted, or each element of an array quoted and joined by ' '. */
export function formatSh(value) {
  if (Array.isArray(value)) return value.map(shWord).join(' ');
  return shWord(value);
}

defineFormat('csv', formatCsv);
defineFormat('tsv', formatTsv);
defineFormat('sh', formatSh);
