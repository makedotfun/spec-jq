// L49-fromjson: fromjson, jq's JSON text parser (nan and NaN accepted, jq's own error messages).

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('parses every JSON value', () => {
  assert.deepEqual(run('fromjson', 'null'), [null]);
  assert.deepEqual(run('fromjson', 'true'), [true]);
  assert.deepEqual(run('fromjson', 'false'), [false]);
  assert.deepEqual(run('fromjson', '123'), [123]);
  assert.deepEqual(run('fromjson', '-0'), [-0]);
  assert.deepEqual(run('fromjson', '0.5'), [0.5]);
  assert.deepEqual(run('fromjson', '1e3'), [1000]);
  assert.deepEqual(run('fromjson', '"abc"'), ['abc']);
  assert.deepEqual(run('fromjson', '[1,2.5,"a",true,null]'), [[1, 2.5, 'a', true, null]]);
  assert.deepEqual(run('fromjson', '{"a":1,"b":[2]}'), [{ a: 1, b: [2] }]);
  assert.deepEqual(run('fromjson', '  42  '), [42]);
  assert.deepEqual(run('fromjson', '[]'), [[]]);
  assert.deepEqual(run('fromjson', '{}'), [{}]);
  assert.deepEqual(run('fromjson', '{"a":1,"a":2}'), [{ a: 2 }]);
});

test('accepts jq number words and lenient numbers', () => {
  assert.deepEqual(run('fromjson', 'nan'), [NaN]);
  assert.deepEqual(run('fromjson', 'NaN'), [NaN]);
  assert.deepEqual(run('fromjson', 'NAN'), [NaN]);
  assert.deepEqual(run('fromjson', '-nan'), [NaN]);
  assert.deepEqual(run('fromjson', 'inf'), [Infinity]);
  assert.deepEqual(run('fromjson', 'Infinity'), [Infinity]);
  assert.deepEqual(run('fromjson', '-Infinity'), [-Infinity]);
  assert.deepEqual(run('fromjson', '+Infinity'), [Infinity]);
  assert.deepEqual(run('fromjson', '01'), [1]);
  assert.deepEqual(run('fromjson', '1.'), [1]);
  assert.deepEqual(run('fromjson', '.5'), [0.5]);
  assert.deepEqual(run('fromjson', '+1'), [1]);
  assert.deepEqual(run('fromjson', '1.e5'), [100000]);
  assert.deepEqual(run('fromjson', '.5e2'), [50]);
  assert.deepEqual(run('fromjson', '[1e400]'), [[Infinity]]);
  assert.deepEqual(run('fromjson', '[1e-400]'), [[0]]);
});

test('reads string escapes and surrogate pairs', () => {
  assert.deepEqual(run('fromjson', '"\\u00e9"'), ['é']);
  assert.deepEqual(run('fromjson', '"\\uD83D\\uDE00"'), ['😀']);
  assert.deepEqual(run('fromjson', '"\\u0041"'), ['A']);
  assert.deepEqual(run('fromjson', '"a\\n b\\t\\/\\\\\\""'), ['a\n b\t/\\"']);
  assert.deepEqual(run('fromjson', '"\\udc00"'), ['�']);
  assert.deepEqual(run('fromjson', '"\\u0000"'), ['\0']);
});

test('raises jq errors on a non-string', () => {
  fails('fromjson', 42, 'number (42) only strings can be parsed');
  fails('fromjson', null, 'null (null) only strings can be parsed');
  fails('fromjson', true, 'boolean (true) only strings can be parsed');
  fails('fromjson', { a: 1 }, 'object ({"a":1}) only strings can be parsed');
  fails('fromjson', [1], 'array ([1]) only strings can be parsed');
});

test('raises jq errors on bad JSON text', () => {
  fails('fromjson', '', "Expected JSON value (while parsing '')");
  fails('fromjson', '  ', "Expected JSON value (while parsing '  ')");
  fails('fromjson', '1 2', "Unexpected extra JSON values (while parsing '1 2')");
  fails('fromjson', 'true false', "Unexpected extra JSON values (while parsing 'true false')");
  fails('fromjson', '{', "Unfinished JSON term at EOF at line 1, column 1 (while parsing '{')");
  fails('fromjson', '[1,2', "Unfinished JSON term at EOF at line 1, column 4 (while parsing '[1,2')");
  fails('fromjson', 'tru', "Invalid literal at EOF at line 1, column 3 (while parsing 'tru')");
  fails('fromjson', 'truex', "Invalid literal at EOF at line 1, column 5 (while parsing 'truex')");
  fails('fromjson', '1e', "Invalid numeric literal at EOF at line 1, column 2 (while parsing '1e')");
  fails('fromjson', '1a', "Invalid numeric literal at EOF at line 1, column 2 (while parsing '1a')");
  fails('fromjson', '{a:1}', "Invalid numeric literal at line 1, column 3 (while parsing '{a:1}')");
  fails('fromjson', '[1,]', "Expected another array element at line 1, column 4 (while parsing '[1,]')");
  fails('fromjson', '{"a":1,}', "Expected another key-value pair at line 1, column 8 (while parsing '{\"a\":1,}')");
  fails('fromjson', '[}', "Unmatched '}' at line 1, column 2 (while parsing '[}')");
  fails('fromjson', '{"a":1]', "Unmatched ']' at line 1, column 7 (while parsing '{\"a\":1]')");
  fails('fromjson', '{1:2}', "Object keys must be strings at line 1, column 3 (while parsing '{1:2}')");
  fails('fromjson', '{"a"}', "Objects must consist of key:value pairs at line 1, column 5 (while parsing '{\"a\"}')");
  fails('fromjson', '[1 2]', "Expected separator between values at line 1, column 5 (while parsing '[1 2]')");
  fails('fromjson', '{"a" 1}', "Expected separator between values at line 1, column 7 (while parsing '{\"a\" 1}')");
  fails('fromjson', ',', "Expected value before ',' at line 1, column 1 (while parsing ',')");
  fails('fromjson', '1:2', "Expected string key before ':' at line 1, column 2 (while parsing '1:2')");
  fails('fromjson', '[1:2]', "':' not as part of an object at line 1, column 3 (while parsing '[1:2]')");
  fails('fromjson', '"abc', "Unfinished string at EOF at line 1, column 4 (while parsing '\"abc')");
  fails('fromjson', '"\\x"', "Invalid escape at line 1, column 4 (while parsing '\"\\x\"')");
  fails('fromjson', '"\\u041"', "Invalid \\uXXXX escape at line 1, column 7 (while parsing '\"\\u041\"')");
  fails('fromjson', '"\\u00g0"', "Invalid characters in \\uXXXX escape at line 1, column 8 (while parsing '\"\\u00g0\"')");
  fails('fromjson', '"\\ud800"', "Invalid \\uXXXX\\uXXXX surrogate pair escape at line 1, column 8 (while parsing '\"\\ud800\"')");
  fails('fromjson', '"\\ud800\\u0041"', "Invalid \\uXXXX\\uXXXX surrogate pair escape at line 1, column 14 (while parsing '\"\\ud800\\u0041\"')");
  fails('fromjson', '"a\tb"', "Invalid string: control characters from U+0000 through U+001F must be escaped at line 1, column 5 (while parsing '\"a\tb\"')");
  fails('fromjson', "'a'", "Invalid string literal; expected \", but got ' at EOF at line 1, column 3 (while parsing ''a'')");
  fails('fromjson', '[1 2', "Expected separator between values at EOF at line 1, column 4 (while parsing '[1 2')");
  fails('fromjson', '[[1],[2]"a"', "Expected separator between values at line 1, column 11 (while parsing '[[1],[2]\"a\"')");
  fails('fromjson', '1 2}', "Unmatched '}' at line 1, column 4 (while parsing '1 2}')");
  fails('fromjson', '1 2{', "Unexpected extra JSON values (while parsing '1 2{')");
  fails('fromjson', '1 2123{1 2Infinity1.5a', "Unexpected extra JSON values (while parsing '1 2123{1 2Infinity1.5a')");
});

test('works through try and catch', () => {
  assert.deepEqual(run('try fromjson catch .', '[1,2]'), [[1, 2]]);
  assert.deepEqual(run('try fromjson catch .', '{'), ["Unfinished JSON term at EOF at line 1, column 1 (while parsing '{')"]);
  assert.deepEqual(run('try (fromjson | . + 1) catch .', '41'), [42]);
  assert.deepEqual(run('try (fromjson | . + 1) catch .', 'x'), ["Invalid numeric literal at EOF at line 1, column 1 (while parsing 'x')"]);
});
