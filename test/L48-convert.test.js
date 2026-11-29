// L48-convert: tostring, tojson, tonumber and toboolean.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('tostring: a string as it is, anything else as its JSON text', () => {
  assert.deepEqual(run('tostring', 'abc'), ['abc']);
  assert.deepEqual(run('tostring', 1), ['1']);
  assert.deepEqual(run('tostring', 1.5), ['1.5']);
  assert.deepEqual(run('tostring', -0), ['-0']);
  assert.deepEqual(run('1e17 + 0 | tostring', null), ['1e+17']);
  assert.deepEqual(run('tostring', null), ['null']);
  assert.deepEqual(run('tostring', true), ['true']);
  assert.deepEqual(run('tostring', [1, 'a']), ['[1,"a"]']);
  assert.deepEqual(run('tostring', { a: 1 }), ['{"a":1}']);
  assert.deepEqual(run('tostring', 'a\nb\u0001c'), ['a\nb\u0001c']);
});

test('tojson: the JSON text of anything, strings quoted', () => {
  assert.deepEqual(run('tojson', 'abc'), ['"abc"']);
  assert.deepEqual(run('tojson', 1), ['1']);
  assert.deepEqual(run('tojson', [1, 'a']), ['[1,"a"]']);
  assert.deepEqual(run('tojson', { a: 1 }), ['{"a":1}']);
  assert.deepEqual(run('tojson', 'a\nb\u0001c'), ['"a\\nb\\u0001c"']);
  assert.deepEqual(run('tojson', '\u007f'), ['"\\u007f"']);
  assert.deepEqual(run('tojson', null), ['null']);
  assert.deepEqual(run('tojson', false), ['false']);
});

test('tonumber: a number as it is, a string read as a number', () => {
  assert.deepEqual(run('tonumber', 1), [1]);
  assert.deepEqual(run('tonumber', 1.5), [1.5]);
  assert.deepEqual(run('tonumber', -0), [-0]);
  assert.deepEqual(run('tonumber', '1'), [1]);
  assert.deepEqual(run('tonumber', '+4'), [4]);
  assert.deepEqual(run('tonumber', '-4'), [-4]);
  assert.deepEqual(run('tonumber', '.5'), [0.5]);
  assert.deepEqual(run('tonumber', '5.'), [5]);
  assert.deepEqual(run('tonumber', '1e3'), [1000]);
  assert.deepEqual(run('tonumber', '1e+3'), [1000]);
  assert.deepEqual(run('tonumber', '1e-3'), [0.001]);
  assert.deepEqual(run('tonumber', '010'), [10]);
  assert.deepEqual(run('tonumber', '00'), [0]);
  assert.deepEqual(run('tonumber', '-.5'), [-0.5]);
  assert.deepEqual(run('tonumber', '+.5'), [0.5]);
  assert.deepEqual(run('tonumber', '5.e3'), [5000]);
  assert.deepEqual(run('tonumber', '-0'), [-0]);
  assert.deepEqual(run('tonumber', '0.30000000000000004'), [0.30000000000000004]);
  assert.deepEqual(run('1 + tonumber + ("10" | tonumber)', 4), [15]);
});

test('tonumber: nan and the infinities read as numbers', () => {
  assert.deepEqual(run('tonumber', 'NaN'), [NaN]);
  assert.deepEqual(run('tonumber', 'nan'), [NaN]);
  assert.deepEqual(run('tonumber', 'Infinity'), [Infinity]);
  assert.deepEqual(run('tonumber', 'inf'), [Infinity]);
  assert.deepEqual(run('tonumber', '-inf'), [-Infinity]);
  assert.deepEqual(run('tonumber', '-Infinity'), [-Infinity]);
  assert.deepEqual(run('tonumber | tostring', 'Infinity'), ['1.7976931348623157e+308']);
  assert.deepEqual(run('tonumber | tostring', 'NaN'), ['null']);
});

test('tonumber: anything else cannot be parsed as a number', () => {
  fails('tonumber', true, 'boolean (true) cannot be parsed as a number');
  fails('tonumber', null, 'null (null) cannot be parsed as a number');
  fails('tonumber', [1], 'array ([1]) cannot be parsed as a number');
  fails('tonumber', {}, 'object ({}) cannot be parsed as a number');
  fails('tonumber', ' 4', 'string (" 4") cannot be parsed as a number');
  fails('tonumber', '4 ', 'string ("4 ") cannot be parsed as a number');
  fails('tonumber', '\t4', 'string ("\\t4") cannot be parsed as a number');
  fails('tonumber', '0x10', 'string ("0x10") cannot be parsed as a number');
  fails('tonumber', '1_000', 'string ("1_000") cannot be parsed as a number');
  fails('tonumber', '1e', 'string ("1e") cannot be parsed as a number');
  fails('tonumber', 'e3', 'string ("e3") cannot be parsed as a number');
  fails('tonumber', '--4', 'string ("--4") cannot be parsed as a number');
  fails('tonumber', '4.5.6', 'string ("4.5.6") cannot be parsed as a number');
  fails('tonumber', '', 'string ("") cannot be parsed as a number');
  fails('tonumber', '.', 'string (".") cannot be parsed as a number');
  fails('tonumber', 'nan(123)', 'string ("nan(123)") cannot be parsed as a number');
  fails('tonumber', '123\u0000456', 'string ("123\\u0000456") cannot be parsed as a number');
});

test('toboolean: a boolean as it is, "true" and "false" read as booleans', () => {
  assert.deepEqual(run('toboolean', true), [true]);
  assert.deepEqual(run('toboolean', false), [false]);
  assert.deepEqual(run('toboolean', 'true'), [true]);
  assert.deepEqual(run('toboolean', 'false'), [false]);
  assert.deepEqual(run('map(toboolean)', ['false', 'true', false, true]), [[false, true, false, true]]);
});

test('toboolean: anything else cannot be parsed as a boolean', () => {
  fails('toboolean', 1, 'number (1) cannot be parsed as a boolean');
  fails('toboolean', 0, 'number (0) cannot be parsed as a boolean');
  fails('toboolean', null, 'null (null) cannot be parsed as a boolean');
  fails('toboolean', [], 'array ([]) cannot be parsed as a boolean');
  fails('toboolean', {}, 'object ({}) cannot be parsed as a boolean');
  fails('toboolean', 'tru', 'string ("tru") cannot be parsed as a boolean');
  fails('toboolean', 'truee', 'string ("truee") cannot be parsed as a boolean');
  fails('toboolean', 'True', 'string ("True") cannot be parsed as a boolean');
  fails('toboolean', ' true', 'string (" true") cannot be parsed as a boolean');
  fails('toboolean', 'true ', 'string ("true ") cannot be parsed as a boolean');
  fails('toboolean', 'true\u0000x', 'string ("true\\u0000x") cannot be parsed as a boolean');
  fails('toboolean', 'false\u0000', 'string ("false\\u0000") cannot be parsed as a boolean');
});

test('convert: round-trips through tostring and tojson', () => {
  assert.deepEqual(run('tostring | tojson', 'a"b'), ['"a\\"b"']);
  assert.deepEqual(run('tojson | tostring', [1, 2]), ['[1,2]']);
  assert.deepEqual(run('tonumber | tostring', '42'), ['42']);
  assert.deepEqual(run('toboolean | tostring', 'false'), ['false']);
});
