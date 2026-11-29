// L49-fromjson: fromjson, jq's JSON text parser with jq's own error messages.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('fromjson parses jq JSON text', () => {
  assert.deepEqual(run('fromjson', '"abc"'), ['abc']);
  assert.deepEqual(run('fromjson', '[1, 2.5, true, null, {"a": [[]]}]'), [[1, 2.5, true, null, { a: [[]] }]]);
  assert.deepEqual(run('fromjson', '  {"a":1}  '), [{ a: 1 }]);
  assert.deepEqual(run('fromjson', '"\\u00e9\\ud83d\\ude00"'), ['é😀']);
  assert.deepEqual(run('fromjson', '"\\ude00"'), ['�']);
  assert.deepEqual(run('fromjson', '+1'), [1]);
  assert.deepEqual(run('fromjson', '.5'), [0.5]);
  assert.deepEqual(run('fromjson', '01'), [1]);
  assert.deepEqual(run('fromjson', 'nan'), [NaN]);
  assert.deepEqual(run('fromjson', 'NaN'), [NaN]);
  assert.deepEqual(run('fromjson', '-Infinity'), [-Infinity]);
  assert.deepEqual(run('fromjson', '{"a":1,"a":2}'), [{ a: 2 }]);
  assert.deepEqual(run('[.[] | tojson | fromjson]', ['foo', 1, ['a', 1, 'b', 2, { foo: 'bar' }]]), [['foo', 1, ['a', 1, 'b', 2, { foo: 'bar' }]]]);
});

test('fromjson errors carry jq messages with line and column', () => {
  fails('fromjson', "{'a': 123}", 'Invalid string literal; expected ", but got \' at line 1, column 5 (while parsing \'{\'a\': 123}\')');
  fails('fromjson', '[1,]', 'Expected another array element at line 1, column 4 (while parsing \'[1,]\')');
  fails('fromjson', '[1 2]', 'Expected separator between values at line 1, column 5 (while parsing \'[1 2]\')');
  fails('fromjson', '{"a"}', 'Objects must consist of key:value pairs at line 1, column 5 (while parsing \'{"a"}\')');
  fails('fromjson', '{1:2}', 'Object keys must be strings at line 1, column 3 (while parsing \'{1:2}\')');
  fails('fromjson', 'tru', 'Invalid literal at EOF at line 1, column 3 (while parsing \'tru\')');
  fails('fromjson', '1e', 'Invalid numeric literal at EOF at line 1, column 2 (while parsing \'1e\')');
  fails('fromjson', '"\\x"', 'Invalid escape at line 1, column 4 (while parsing \'"\\x"\')');
  fails('fromjson', '"\\u00g0"', 'Invalid characters in \\uXXXX escape at line 1, column 8 (while parsing \'"\\u00g0"\')');
  fails('fromjson', '"\\ud83d"', 'Invalid \\uXXXX\\uXXXX surrogate pair escape at line 1, column 8 (while parsing \'"\\ud83d"\')');
  fails('fromjson', '"a\tb"', 'Invalid string: control characters from U+0000 through U+001F must be escaped at line 1, column 5 (while parsing \'"a\tb"\')');
  fails('fromjson', '[1', 'Unfinished JSON term at EOF at line 1, column 2 (while parsing \'[1\')');
  fails('fromjson', '"abc', 'Unfinished string at EOF at line 1, column 4 (while parsing \'"abc\')');
  fails('fromjson', ']', "Unmatched ']' at line 1, column 1 (while parsing ']')");
  fails('fromjson', '[1:2]', "':' not as part of an object at line 1, column 3 (while parsing '[1:2]')");
  fails('fromjson', '1:2', "Expected string key before ':' at line 1, column 2 (while parsing '1:2')");
  fails('fromjson', '1 2', "Unexpected extra JSON values (while parsing '1 2')");
  fails('fromjson', ' ', "Expected JSON value (while parsing ' ')");
  fails('fromjson', '[\n1,\n2,\n]', "Expected another array element at line 4, column 1 (while parsing '[\n1,\n2,\n]')");
  fails('fromjson', 1, 'number (1) only strings can be parsed');
  fails('fromjson', null, 'null (null) only strings can be parsed');
});

test('fromjson stops at depth 10000', () => {
  const deep = `${'['.repeat(10001)}${']'.repeat(10001)}`;
  assert.throws(() => run('fromjson', deep), (e) => e.value.startsWith('Exceeds depth limit for parsing at line 1, column 10001'));
  const ok = `${'['.repeat(10000)}1${']'.repeat(10000)}`;
  assert.equal(run('fromjson | type', ok)[0], 'array');
});
