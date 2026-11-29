// L58-formats-tabular: the formats @csv, @tsv and @sh. Its row is in DESIGN.md "Leaves", after jq-1.8.2's
// formats of the same names (DESIGN.md "Wave 3: what jq-1.8.2 answers", "Formats").
//
// @csv and @tsv take an array and join one field per element with `,` and a tab. A string is quoted for @csv
// and written bare for @tsv; a number is its JSON text (NaN an empty field, as null is); a boolean is bare;
// an array or object in the row raises. @sh quotes a string input or each string of an array, writes numbers,
// booleans and null bare, and raises for an array or object. U+0000 is written `\0` in all three.

import { formatNumber } from '../core/dump.js';
import { typeError } from '../core/messages.js';
import { defineFormat } from '../core/registry.js';
import { renderText } from '../eval/basics.js';

/** A string as a @csv field: wrapped in `"`, with `"` doubled and NUL as `\0`. */
function csvString(text) {
  return `"${text.replace(/["\0]/g, (ch) => (ch === '"' ? '""' : '\\0'))}"`;
}

const TSV_ESCAPES = { '\\': '\\\\', '\0': '\\0', '\t': '\\t', '\n': '\\n', '\r': '\\r' };

/** A string as a @tsv field: bare, with tab, newline, carriage return, backslash and NUL escaped. */
function tsvString(text) {
  return text.replace(/[\\\0\t\n\r]/g, (ch) => TSV_ESCAPES[ch]);
}

/**
 * The field of `value` in a @csv or @tsv row: a string by `formatString`, a number its text, null and NaN
 * empty, a boolean bare, an array or object refused.
 */
function rowField(value, formatString) {
  if (typeof value === 'string') return formatString(value);
  if (value === null || Number.isNaN(value)) return '';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  throw typeError(value, 'is not valid in a csv row');
}

/** The shell word of `value`: a string single-quoted, anything else its text, an array or object refused. */
function shWord(value) {
  if (typeof value === 'string') return `'${value.replace(/['\0]/g, (ch) => (ch === "'" ? "'\\''" : '\\0'))}'`;
  if (Array.isArray(value) || (value !== null && typeof value === 'object')) {
    throw typeError(value, 'can not be escaped for shell');
  }
  return renderText(value);
}

/** @csv: the array's fields joined with commas; anything else raises. */
function formatCsv(value) {
  if (!Array.isArray(value)) throw typeError(value, 'cannot be csv-formatted, only array');
  return value.map((field) => rowField(field, csvString)).join(',');
}

/** @tsv: the array's fields joined with tabs; anything else raises. */
function formatTsv(value) {
  if (!Array.isArray(value)) throw typeError(value, 'cannot be tsv-formatted, only array');
  return value.map((field) => rowField(field, tsvString)).join('\t');
}

/** @sh: one shell word, or an array's words joined with spaces. */
function formatSh(value) {
  if (Array.isArray(value)) return value.map(shWord).join(' ');
  return shWord(value);
}

defineFormat('csv', formatCsv);
defineFormat('tsv', formatTsv);
defineFormat('sh', formatSh);
