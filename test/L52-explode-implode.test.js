// L52-explode-implode: `explode` and `implode`, code points, surrogate pairs and invalid input.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { explodeString, implodeArray } from '../src/builtins/explode-implode.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('explode reads code points, astral characters as one', () => {
  assert.deepEqual(run('explode', 'abc'), [[97, 98, 99]]);
  assert.deepEqual(run('explode', ''), [[]]);
  assert.deepEqual(run('explode', 'Aé😀'), [[65, 233, 128512]]);
  assert.deepEqual(explodeString('𝄞'), [119070]);
});

test('implode writes code points back, truncating fractions toward zero', () => {
  assert.deepEqual(run('implode', [72, 105]), ['Hi']);
  assert.deepEqual(run('implode', []), ['']);
  assert.deepEqual(run('implode', [128512, 65.99, -0.5]), ['😀A\u0000']);
  assert.deepEqual(implodeArray([233]), 'é');
});

test('implode replaces a number that names no code point with U+FFFD', () => {
  assert.deepEqual(
    run('implode|explode', [-1, 0, 1, 1114111, 1114112, 55295, 55296, 57343, 57344, 1.1, 1.9]),
    [[65533, 0, 1, 1114111, 65533, 55295, 65533, 65533, 57344, 1, 1]],
  );
});

test('the input errors are jq plain messages; a bad element is the type-error shape', () => {
  fails('explode', 1, 'explode input must be a string');
  fails('explode', null, 'explode input must be a string');
  fails('explode', [1], 'explode input must be a string');
  fails('implode', 'abc', 'implode input must be an array');
  fails('implode', 1, 'implode input must be an array');
  fails('implode', ['a'], "string (\"a\") can't be imploded, unicode codepoint needs to be numeric");
  fails('implode', [null], "null (null) can't be imploded, unicode codepoint needs to be numeric");
  fails('implode', [true], "boolean (true) can't be imploded, unicode codepoint needs to be numeric");
  fails('implode', [[65]], "array ([65]) can't be imploded, unicode codepoint needs to be numeric");
});
