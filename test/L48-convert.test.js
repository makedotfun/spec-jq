// L48-convert: tostring, tojson, tonumber and toboolean.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('tostring and tojson write jq text', () => {
  assert.deepEqual(run('tostring', 'abc'), ['abc']);
  assert.deepEqual(run('tostring', 123), ['123']);
  assert.deepEqual(run('tostring', null), ['null']);
  assert.deepEqual(run('tostring', [1, 2]), ['[1,2]']);
  assert.deepEqual(run('tostring', { a: 1 }), ['{"a":1}']);
  assert.deepEqual(run('tojson', 'abc'), ['"abc"']);
  assert.deepEqual(run('tojson', 1.5), ['1.5']);
  assert.deepEqual(run('tojson', 'a"b'), ['"a\\"b"']);
  assert.deepEqual(run('tojson', { a: 'x\ny', b: [1, { c: null }] }), ['{"a":"x\\ny","b":[1,{"c":null}]}']);
});

test('tojson skips values nested past depth 10000', () => {
  // 10001 nested arrays around 5, folded up by reduce so the test needs no other leaf.
  const [text] = run('reduce .[] as $_ (5; [.]) | tojson', Array(10001).fill(0));
  assert.equal(text.length, 20021);
  assert.equal(text.slice(10001, 10020), '<skipped: too deep>');
  const [shallow] = run('reduce .[] as $_ (5; [.]) | tojson', Array(10000).fill(0));
  assert.equal(shallow.includes('skipped'), false);
});

test('tonumber reads jq number literals', () => {
  assert.deepEqual(run('tonumber', '1e3'), [1000]);
  assert.deepEqual(run('tonumber', '.5'), [0.5]);
  assert.deepEqual(run('tonumber', '5.'), [5]);
  assert.deepEqual(run('tonumber', '+5.43'), [5.43]);
  assert.deepEqual(run('tonumber', '007'), [7]);
  assert.deepEqual(run('tonumber', 'inf'), [Infinity]);
  assert.deepEqual(run('tonumber', '-Infinity'), [-Infinity]);
  assert.deepEqual(run('tonumber', 'INFINITY'), [Infinity]);
  assert.deepEqual(run('tonumber', 'nan'), [NaN]);
  assert.deepEqual(run('tonumber', 'sNaN'), [NaN]);
  assert.deepEqual(run('tonumber', 'nan0'), [NaN]);
  assert.deepEqual(run('tonumber', 5.5), [5.5]);
  fails('tonumber', ' 5 ', 'string (" 5 ") cannot be parsed as a number');
  fails('tonumber', '0x10', 'string ("0x10") cannot be parsed as a number');
  fails('tonumber', '5a', 'string ("5a") cannot be parsed as a number');
  fails('tonumber', '', 'string ("") cannot be parsed as a number');
  fails('tonumber', 'nan1', 'string ("nan1") cannot be parsed as a number');
  fails('tonumber', true, 'boolean (true) cannot be parsed as a number');
  fails('tonumber', null, 'null (null) cannot be parsed as a number');
  fails('tonumber', [], 'array ([]) cannot be parsed as a number');
});

test('toboolean reads only true and false', () => {
  assert.deepEqual(run('toboolean', 'true'), [true]);
  assert.deepEqual(run('toboolean', 'false'), [false]);
  assert.deepEqual(run('toboolean', true), [true]);
  assert.deepEqual(run('map(toboolean)', ['false', 'true', false, true]), [[false, true, false, true]]);
  fails('toboolean', 'True', 'string ("True") cannot be parsed as a boolean');
  fails('toboolean', ' true', 'string (" true") cannot be parsed as a boolean');
  fails('toboolean', 1, 'number (1) cannot be parsed as a boolean');
  fails('toboolean', null, 'null (null) cannot be parsed as a boolean');
});
