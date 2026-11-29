// L58-formats-tabular: @csv, @tsv and @sh. Every expected value is what jq-1.8.2 answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { tabularNumber } from '../src/builtins/formats-tabular.js';

const run = (filter, input) => [...jq(filter, input)];
const gives = (filter, input, ...outputs) => assert.deepEqual(run(filter, input), outputs);
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('tabularNumber writes a number as jq writes a literal number', () => {
  assert.equal(tabularNumber(1e17), '1E+17');
  assert.equal(tabularNumber(1e-5), '0.00001');
  assert.equal(tabularNumber(1e-7), '1E-7');
  assert.equal(tabularNumber(1.5e-5), '0.000015');
  assert.equal(tabularNumber(2.5e-10), '2.5E-10');
  assert.equal(tabularNumber(1 / 3), '0.3333333333333333');
  assert.equal(tabularNumber(100), '100');
  assert.equal(tabularNumber(123.456), '123.456');
  assert.equal(tabularNumber(-0), '-0');
  assert.equal(tabularNumber(0), '0');
  assert.equal(tabularNumber(Infinity), '1.7976931348623157e+308');
  assert.equal(tabularNumber(-Infinity), '-1.7976931348623157e+308');
  assert.equal(tabularNumber(Number.NaN), 'null');
});

test('@csv writes one row, strings quoted', () => {
  gives('@csv', ['a', 'b, c', 1, true, null], '"a","b, c",1,true,');
  gives('@csv', [], '');
  gives('@csv', [1, 2, 3], '1,2,3');
  gives('@csv', [null, false, 0, ''], ',false,0,""');
  gives('@csv', ['a"b', 'c\\d'], '"a""b","c\\d"');
  gives('@csv', ['a\0b'], '"a\\0b"');
  gives('@csv', ['a\x01b', 'a\x7fb'], '"a\x01b","a\x7fb"');
  gives('@csv', ['a\nb', 'a\tb', 'a\rb'], '"a\nb","a\tb","a\rb"');
  gives('@csv', [1e17, 1e-5, 1e-7, 0.00001], '1E+17,0.00001,1E-7,0.00001');
  gives('@csv', ['é😀'], '"é😀"');
});

test('@csv refuses a row that is not an array and a field that is not scalar', () => {
  fails('@csv', 1, 'number (1) cannot be csv-formatted, only array');
  fails('@csv', 'x', 'string ("x") cannot be csv-formatted, only array');
  fails('@csv', null, 'null (null) cannot be csv-formatted, only array');
  fails('@csv', {}, 'object ({}) cannot be csv-formatted, only array');
  fails('@csv', [[]], 'array ([]) is not valid in a csv row');
  fails('@csv', [{}], 'object ({}) is not valid in a csv row');
  fails('@csv', [1, [2]], 'array ([2]) is not valid in a csv row');
  fails('@csv', [1, { a: 1 }], 'object ({"a":1}) is not valid in a csv row');
});

test('@tsv writes one row, tab-separated, with escapes', () => {
  gives('@tsv', ['a', 'b\tc', 1, true, null], 'a\tb\\tc\t1\ttrue\t');
  gives('@tsv', [], '');
  gives('@tsv', ['a\nb', 'c\rd', 'e\\f', 'g\th'], 'a\\nb\tc\\rd\te\\\\f\tg\\th');
  gives('@tsv', ['a\0b'], 'a\\0b');
  gives('@tsv', ['a\x01b', 'a\x7fb'], 'a\x01b\ta\x7fb');
  gives('@tsv', ['a"b'], 'a"b');
  gives('@tsv', [1e16, 1e-7, 0.0001], '1E+16\t1E-7\t0.0001');
  gives('@tsv', [null, false, 0, ''], '\tfalse\t0\t');
});

test('@tsv refuses a row that is not an array and a field that is not scalar', () => {
  fails('@tsv', 1, 'number (1) cannot be tsv-formatted, only array');
  fails('@tsv', [[]], 'array ([]) is not valid in a csv row');
  fails('@tsv', [{}], 'object ({}) is not valid in a csv row');
});

test('@sh quotes a string, writes the rest bare', () => {
  gives('@sh', 'a b', "'a b'");
  gives('@sh', "a'b", "'a'\\''b'");
  gives('@sh', 1, '1');
  gives('@sh', true, 'true');
  gives('@sh', null, 'null');
  gives('@sh', ['a', 1, true, null], "'a' 1 true null");
  gives('@sh', [], '');
  gives('@sh', [''], "''");
  gives('@sh', ['', ''], "'' ''");
  gives('@sh', ['a b', 'c'], "'a b' 'c'");
  gives('@sh', 'a\nb', "'a\nb'");
  gives('@sh', 'a\0b', "'a\\0b'");
  gives('@sh', 'a\\b', "'a\\b'");
  gives('@sh', 'a"b', '\'a"b\'');
  gives('@sh', [1e16, 1e-7], '1E+16 1E-7');
  gives('@sh', [1.5, -0, 2e3], '1.5 -0 2000');
});

test('@sh refuses an array or object where a word belongs', () => {
  fails('@sh', [['a']], 'array (["a"]) can not be escaped for shell');
  fails('@sh', [{}], 'object ({}) can not be escaped for shell');
  fails('@sh', {}, 'object ({}) can not be escaped for shell');
  fails('@sh', [[{ x: 1 }]], 'array ([{"x":1}]) can not be escaped for shell');
});

test('format("csv" | "tsv" | "sh") and the template form use the same formats', () => {
  gives('format("csv")', ['a', 1], '"a",1');
  gives('format("tsv")', ['a', 1], 'a\t1');
  gives('format("sh")', 'a b', "'a b'");
  gives('format("sh")', ['a', 1], "'a' 1");
  gives('@csv "x \\(.) y"', ['z'], 'x "z" y');
  gives('@tsv "row: \\(.)"', ['a', 1], 'row: a\t1');
  gives('@sh "echo \\(.)"', 'a b', "echo 'a b'");
  // format("base32") is L59's: its stub still raises not-implemented until that leaf lands.
});
