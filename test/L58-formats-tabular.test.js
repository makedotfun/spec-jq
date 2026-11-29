// L58-formats-tabular: the formats @csv, @tsv and @sh. Every expected value is what jq-1.8.2 answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const gives = (filter, input, ...outputs) => assert.deepEqual(run(filter, input), outputs);
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('@csv quotes strings and writes scalars bare', () => {
  gives('@csv', [1, 'a', true, null], '1,"a",true,');
  gives('@csv', [], '');
  gives('@csv', [''], '""');
  gives('@csv', ['a"b', 'c,d', 'e\nf', 'g\rh', 'i\tj'], '"a""b","c,d","e\nf","g\rh","i\tj"');
  gives('@csv', [null, true, false], ',true,false');
  gives('@csv', [1.5, 100, 0.0001, 0, -0], '1.5,100,0.0001,0,-0');
  gives('@csv', ['é😀', 'a/b'], '"é😀","a/b"');
  gives('@csv', ['"', '""', ','], '"""","""""",","');
});

test('@csv writes NUL as \\0 and leaves other control characters alone', () => {
  gives('@csv', ['a\0b'], '"a\\0b"');
  gives('@csv', ['a\u0001b\u007f'], '"a\u0001b\u007f"');
  gives('@csv', ['a\bb\vc\fd'], '"a\bb\vc\fd"');
});

test('@csv writes numbers as formatNumber does, NaN as an empty field', () => {
  gives('[1e17+0, 1e-5+0, 1e21+0, 5e-324+0]|@csv', null, '1e+17,1e-05,1e+21,5e-324');
  gives('[0.1+0.2, 123456789012345678+0]|@csv', null, '0.30000000000000004,123456789012345680');
  gives('[0*-1, 0]|@csv', null, '-0,0');
  gives('[infinite, -infinite]|@csv', null, '1.7976931348623157e+308,-1.7976931348623157e+308');
  gives('[nan, 1]|@csv', null, ',1');
});

test('@csv refuses a non-array and an array or object in the row', () => {
  for (const [input, message] of [
    [null, 'null (null) cannot be csv-formatted, only array'],
    [123, 'number (123) cannot be csv-formatted, only array'],
    ['x', 'string ("x") cannot be csv-formatted, only array'],
    [true, 'boolean (true) cannot be csv-formatted, only array'],
    [{ a: 1 }, 'object ({"a":1}) cannot be csv-formatted, only array'],
  ]) fails('@csv', input, message);
  fails('@csv', [[1], 2], 'array ([1]) is not valid in a csv row');
  fails('@csv', [{ a: 1 }], 'object ({"a":1}) is not valid in a csv row');
  fails('@csv', [['a'.repeat(100)]], 'array (["aaaaaaaaaaaaaaaaaaaaaaa...]) is not valid in a csv row');
  fails('@csv', 'x'.repeat(100), 'string ("xxxxxxxxxxxxxxxxxxxxxxxx...") cannot be csv-formatted, only array');
  gives('try @csv catch .', 'x', 'string ("x") cannot be csv-formatted, only array');
});

test('@tsv escapes tab, newline, carriage return, backslash and NUL', () => {
  gives('@tsv', [1, 'a', true, null], '1\ta\ttrue\t');
  gives('@tsv', [], '');
  gives('@tsv', ['a"b', 'c\td', 'e\nf', 'g\rh', 'i\\j', ''], 'a"b\tc\\td\te\\nf\tg\\rh\ti\\\\j\t');
  gives('@tsv', ['\t', '\n', '\\'], '\\t\t\\n\t\\\\');
  gives('@tsv', ['a\0b'], 'a\\0b');
  gives('@tsv', ['a\u0001b\u007f'], 'a\u0001b\u007f');
  gives('@tsv', ['é😀'], 'é😀');
});

test('@tsv writes numbers like @csv and refuses the same inputs', () => {
  gives('[1e17+0, 1e-5+0, 1e21+0, 5e-324+0]|@tsv', null, '1e+17\t1e-05\t1e+21\t5e-324');
  gives('[0*-1, 0]|@tsv', null, '-0\t0');
  gives('[infinite, -infinite]|@tsv', null, '1.7976931348623157e+308\t-1.7976931348623157e+308');
  gives('[nan, 1]|@tsv', null, '\t1');
  fails('@tsv', 'x', 'string ("x") cannot be tsv-formatted, only array');
  fails('@tsv', null, 'null (null) cannot be tsv-formatted, only array');
  fails('@tsv', [[1]], 'array ([1]) is not valid in a csv row');
  fails('@tsv', [{ k: 'v'.repeat(50) }], 'object ({"k":"vvvvvvvvvvvvvvvvvvv...}) is not valid in a csv row');
});

test('@sh single-quotes strings and writes scalars bare', () => {
  gives('@sh', 'abc', "'abc'");
  gives('@sh', '', "''");
  gives('@sh', "a'b", "'a'\\''b'");
  gives('@sh', "'", "''\\'''");
  gives('@sh', "''", "''\\'''\\'''");
  gives('@sh', 'a b', "'a b'");
  gives('@sh', 'a\nb', "'a\nb'");
  gives('@sh', 'a\0b', "'a\\0b'");
  gives('@sh', 'a\u0001b\u007f', "'a\u0001b\u007f'");
  gives('@sh', '\\$HOME`id`a;b', "'\\$HOME`id`a;b'");
  gives('@sh', 123, '123');
  gives('@sh', null, 'null');
  gives('@sh', true, 'true');
  gives('@sh', 1.5, '1.5');
  gives('[1e17+0, 1e-5+0]|@sh', null, '1e+17 1e-05');
  gives('0*-1|@sh', null, '-0');
  gives('[infinite, -infinite]|@sh', null, '1.7976931348623157e+308 -1.7976931348623157e+308');
  gives('nan|@sh', null, 'null');
});

test('@sh joins an array with spaces and refuses an array or object in it', () => {
  gives('@sh', [1, "a'b", true, null, 1.5], "1 'a'\\''b' true null 1.5");
  gives('@sh', [], '');
  gives('@sh', ['a\0b', 'c\nd', 'e\\f', 'f"g', 'h`i', 'j$k'], "'a\\0b' 'c\nd' 'e\\f' 'f\"g' 'h`i' 'j$k'");
  fails('@sh', [[1]], 'array ([1]) can not be escaped for shell');
  fails('@sh', [{ a: 1 }], 'object ({"a":1}) can not be escaped for shell');
  fails('@sh', { a: 1 }, 'object ({"a":1}) can not be escaped for shell');
  fails('@sh', [1, [2]], 'array ([2]) can not be escaped for shell');
  gives('try @sh catch .', { a: 1 }, 'object ({"a":1}) can not be escaped for shell');
});

test('a format before a string formats its interpolations alone', () => {
  gives('@csv "\\(.)"', [1, 'a'], '1,"a"');
  gives('@tsv "\\(.)"', [1, 'a'], '1\ta');
  gives('@sh "\\(.)"', "a'b", "'a'\\''b'");
  gives('format("csv")', [1, 'x'], '1,"x"');
  gives('format("tsv")', [1, 'x'], '1\tx');
  gives('format("sh")', 'a', "'a'");
  gives('@csv, @tsv, @sh', [1, 'a'], '1,"a"', '1\ta', "1 'a'");
});
