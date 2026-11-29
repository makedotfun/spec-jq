// L48-convert: tostring, tojson, tonumber, toboolean — jq-1.8.2's conversions, its number-text grammar and
// its two "cannot be parsed" messages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('tostring: a string is itself, anything else is its JSON text', () => {
  assert.deepEqual(run('tostring', 'hello'), ['hello']);
  assert.deepEqual(run('tostring', ''), ['']);
  assert.deepEqual(run('tostring', 1.5), ['1.5']);
  assert.deepEqual(run('tostring', -0), ['-0']);
  assert.deepEqual(run('tostring', true), ['true']);
  assert.deepEqual(run('tostring', null), ['null']);
  assert.deepEqual(run('tostring', [1, 'a']), ['[1,"a"]']);
  assert.deepEqual(run('tostring', { b: 1, a: [true, null] }), ['{"b":1,"a":[true,null]}']);
});

test('tojson: the canonical dump of any value', () => {
  assert.deepEqual(run('tojson', 'x\u0001y\u007f'), ['"x\\u0001y\\u007f"']);
  assert.deepEqual(run('tojson', 'a"b\\c'), ['"a\\"b\\\\c"']);
  assert.deepEqual(run('tojson', { b: 1, a: 2 }), ['{"b":1,"a":2}']);
  assert.deepEqual(run('tojson', []), ['[]']);
  assert.deepEqual(run('tojson', {}), ['{}']);
  assert.deepEqual(run('tojson', 0.30000000000000004), ['0.30000000000000004']);
});

test('tonumber: a number is itself', () => {
  assert.deepEqual(run('tonumber', 4.5), [4.5]);
  assert.deepEqual(run('tonumber', -0), [-0]);
  assert.deepEqual(run('tonumber', 21), [21]);
});

test('tonumber: the texts jq accepts', () => {
  const ok = (text, value) => assert.deepEqual(run('tonumber', text), [value]);
  ok('1', 1);
  ok('+1', 1);
  ok('-876', -876);
  ok('6.7', 6.7);
  ok('.89', 0.89);
  ok('-.5', -0.5);
  ok('+5.43', 5.43);
  ok('1.', 1);
  ok('5.e3', 5000);
  ok('0.e1', 0);
  ok('01', 1);
  ok('007', 7);
  ok('00.50', 0.5);
  ok('1e3', 1000);
  ok('1E+3', 1000);
  ok('0.5e2', 50);
  ok('1e999', Infinity);
  ok('-1e999', -Infinity);
  ok('1e-999', 0);
  ok('Infinity', Infinity);
  ok('-inf', -Infinity);
  ok('+INFINITY', Infinity);
  assert.ok(Number.isNaN(run('tonumber', 'NaN')[0]));
  assert.ok(Number.isNaN(run('tonumber', 'snan')[0]));
  assert.ok(Object.is(run('tonumber', '-0')[0], -0));
  assert.ok(Object.is(run('tonumber', '-1e-999')[0], -0));
});

test('tonumber: a text makes the directly rounded double', () => {
  assert.deepEqual(run('tonumber', '0.30000000000000004'), [0.30000000000000004]);
  assert.deepEqual(run('tonumber', '3.141592653589793238462643383279'), [3.141592653589793]);
  assert.deepEqual(run('tonumber', '9007199254740993'), [9007199254740992]);
  // Just above the midpoint (…05551) between 0.5 and its successor: rounds up, as jq answers. The case
  // records read a bare number as JSON.parse reads jq's literal text (tools/canon.mjs), which is this
  // direct rounding. (jq's literal double, rounded to 17 digits first, is L84's wave-4 refinement.)
  assert.deepEqual(run('tonumber', '0.50000000000000005554'), [0.5000000000000001]);
});

test('tonumber: everything else is the one message', () => {
  const bad = (input, shown) => fails('tonumber', input, `${shown} cannot be parsed as a number`);
  bad(true, 'boolean (true)');
  bad(null, 'null (null)');
  bad([], 'array ([])');
  bad({}, 'object ({})');
  bad(' 4', 'string (" 4")');
  bad('5 ', 'string ("5 ")');
  bad('2a', 'string ("2a")');
  bad('', 'string ("")');
  bad('.', 'string (".")');
  bad('-.', 'string ("-.")');
  bad('1e', 'string ("1e")');
  bad('0x10', 'string ("0x10")');
  bad('1_000', 'string ("1_000")');
  bad('qNaN', 'string ("qNaN")');
  bad('NaN123', 'string ("NaN123")');
  bad('123\u0000456', 'string ("123\\u0000456")');
});

test('toboolean: booleans and their names', () => {
  assert.deepEqual(run('toboolean', true), [true]);
  assert.deepEqual(run('toboolean', false), [false]);
  assert.deepEqual(run('toboolean', 'true'), [true]);
  assert.deepEqual(run('toboolean', 'false'), [false]);
});

test('toboolean: everything else is the one message', () => {
  const bad = (input, shown) => fails('toboolean', input, `${shown} cannot be parsed as a boolean`);
  bad(null, 'null (null)');
  bad(0, 'number (0)');
  bad('tru', 'string ("tru")');
  bad('truee', 'string ("truee")');
  bad('fals', 'string ("fals")');
  bad('falsee', 'string ("falsee")');
  bad('TRUE', 'string ("TRUE")');
  bad(' true', 'string (" true")');
  bad([], 'array ([])');
  bad({}, 'object ({})');
  bad('true\u0000x', 'string ("true\\u0000x")');
  bad('false\u0000', 'string ("false\\u0000")');
});
