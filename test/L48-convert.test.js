import assert from 'node:assert/strict';
import test from 'node:test';
import { jq, JqError } from '../src/index.js';

function outputs(filter, input = null) {
  return JSON.parse(JSON.stringify([...jq(filter, input)]));
}

function runtime(message) {
  return (error) => error instanceof JqError && error.value === message;
}

function raw(filter, input = null) {
  return [...jq(filter, input)];
}

test('tostring answers a string itself and any other value by its JSON text', () => {
  assert.deepEqual(outputs('tostring', 1), ['1']);
  assert.deepEqual(outputs('tostring', 1.5), ['1.5']);
  assert.deepEqual(outputs('tostring', 0), ['0']);
  assert.deepEqual(outputs('tostring', 1000), ['1000']);
  assert.deepEqual(outputs('tostring', 1e17), ['1e+17']);
  assert.deepEqual(outputs('tostring', 1e-5), ['1e-05']);
  assert.deepEqual(outputs('"abc" | tostring'), ['abc']);
  assert.deepEqual(outputs('"a\\"b" | tostring'), ['a"b']);
  assert.deepEqual(outputs('"a\\nb" | tostring'), ['a\nb']);
  assert.deepEqual(outputs('"1.50" | tostring'), ['1.50']);
  assert.deepEqual(outputs('true | tostring'), ['true']);
  assert.deepEqual(outputs('false | tostring'), ['false']);
  assert.deepEqual(outputs('null | tostring'), ['null']);
  assert.deepEqual(outputs('[] | tostring'), ['[]']);
  assert.deepEqual(outputs('[1, "a"] | tostring'), ['[1,"a"]']);
  assert.deepEqual(outputs('{} | tostring'), ['{}']);
  assert.deepEqual(outputs('{"a": 1} | tostring'), ['{"a":1}']);
  assert.deepEqual(outputs('"café" | tostring'), ['café']);
  assert.deepEqual(outputs('"-0" | tonumber | tostring'), ['-0']);
  assert.deepEqual(outputs('"Infinity" | tonumber | tostring'), ['1.7976931348623157e+308']);
  assert.deepEqual(outputs('"NaN" | tonumber | tostring'), ['null']);
});

test('tojson answers the compact JSON text of any value, as a string', () => {
  assert.deepEqual(outputs('tojson', 1), ['1']);
  assert.deepEqual(outputs('tojson', 1.5), ['1.5']);
  assert.deepEqual(outputs('tojson', 0), ['0']);
  assert.deepEqual(outputs('tojson', 1e17), ['1e+17']);
  assert.deepEqual(outputs('"abc" | tojson'), ['"abc"']);
  assert.deepEqual(outputs('"a\\"b" | tojson'), ['"a\\"b"']);
  assert.deepEqual(outputs('true | tojson'), ['true']);
  assert.deepEqual(outputs('false | tojson'), ['false']);
  assert.deepEqual(outputs('null | tojson'), ['null']);
  assert.deepEqual(outputs('[] | tojson'), ['[]']);
  assert.deepEqual(outputs('[1, "a"] | tojson'), ['[1,"a"]']);
  assert.deepEqual(outputs('{} | tojson'), ['{}']);
  assert.deepEqual(outputs('{"a": 1} | tojson'), ['{"a":1}']);
  assert.deepEqual(outputs('"café" | tojson'), ['"café"']);
  assert.deepEqual(outputs('"-0" | tonumber | tojson'), ['-0']);
  assert.deepEqual(outputs('{"a": [1, 2.5, "x", true, null]} | tojson'), ['{"a":[1,2.5,"x",true,null]}']);
});

test('tonumber answers a number itself', () => {
  assert.deepEqual(outputs('tonumber', 4), [4]);
  assert.deepEqual(outputs('tonumber', 0), [0]);
  assert.deepEqual(outputs('tonumber', -7.5), [-7.5]);
  assert.deepEqual(outputs('1 + tonumber + ("10" | tonumber)', 4), [15]);
});

test('tonumber reads every whole number text, with sign, fraction and exponent', () => {
  assert.deepEqual(outputs('"1" | tonumber'), [1]);
  assert.deepEqual(outputs('"6.7" | tonumber'), [6.7]);
  assert.deepEqual(outputs('".89" | tonumber'), [0.89]);
  assert.deepEqual(outputs('"-876" | tonumber'), [-876]);
  assert.deepEqual(outputs('"+5.43" | tonumber'), [5.43]);
  assert.deepEqual(outputs('"1." | tonumber'), [1]);
  assert.deepEqual(outputs('"1.e3" | tonumber'), [1000]);
  assert.deepEqual(outputs('".5e2" | tonumber'), [50]);
  assert.deepEqual(outputs('"5e-2" | tonumber'), [0.05]);
  assert.deepEqual(outputs('"+.5e-2" | tonumber'), [0.005]);
  assert.deepEqual(outputs('"00" | tonumber'), [0]);
  assert.deepEqual(outputs('"01" | tonumber'), [1]);
  assert.deepEqual(outputs('"0.0" | tonumber'), [0]);
  assert.deepEqual(outputs('"1e3" | tonumber'), [1000]);
  assert.deepEqual(outputs('"1E+17" | tonumber'), [1e17]);
  assert.deepEqual(outputs('"1e-05" | tonumber'), [0.00001]);
  assert.deepEqual(outputs('"0e999" | tonumber'), [0]);
  assert.deepEqual(outputs('"123456789012345678901234567890" | tonumber'), [1.2345678901234568e29]);
});

test('tonumber reads the words nan, inf and infinity in any case, with a sign', () => {
  assert.ok(Number.isNaN(raw('"NaN" | tonumber')[0]));
  assert.ok(Number.isNaN(raw('"nan" | tonumber')[0]));
  assert.ok(Number.isNaN(raw('"-nan" | tonumber')[0]));
  assert.ok(Number.isNaN(raw('"NAN" | tonumber')[0]));
  assert.equal(raw('"Infinity" | tonumber')[0], Infinity);
  assert.equal(raw('"inf" | tonumber')[0], Infinity);
  assert.equal(raw('"INF" | tonumber')[0], Infinity);
  assert.equal(raw('"+inf" | tonumber')[0], Infinity);
  assert.equal(raw('"-Infinity" | tonumber')[0], -Infinity);
  assert.equal(raw('"-inf" | tonumber')[0], -Infinity);
  assert.equal(raw('"infinity" | tonumber')[0], Infinity);
});

test('tonumber refuses whitespace, trailing junk and anything that is not a number text', () => {
  const bad = [
    ['"2a"', 'string ("2a") cannot be parsed as a number'],
    ['" 4"', 'string (" 4") cannot be parsed as a number'],
    ['"5 "', 'string ("5 ") cannot be parsed as a number'],
    ['""', 'string ("") cannot be parsed as a number'],
    ['" "', 'string (" ") cannot be parsed as a number'],
    ['"0x10"', 'string ("0x10") cannot be parsed as a number'],
    ['"1_000"', 'string ("1_000") cannot be parsed as a number'],
    ['"."', 'string (".") cannot be parsed as a number'],
    ['"+"', 'string ("+") cannot be parsed as a number'],
    ['"-"', 'string ("-") cannot be parsed as a number'],
    ['"1e"', 'string ("1e") cannot be parsed as a number'],
    ['"1e+"', 'string ("1e+") cannot be parsed as a number'],
    ['"nan(1)"', 'string ("nan(1)") cannot be parsed as a number'],
    ['"infi"', 'string ("infi") cannot be parsed as a number'],
    ['"infinit"', 'string ("infinit") cannot be parsed as a number'],
    ['"1..2"', 'string ("1..2") cannot be parsed as a number'],
    ['"1.2.3"', 'string ("1.2.3") cannot be parsed as a number'],
    ['"1e++3"', 'string ("1e++3") cannot be parsed as a number'],
    ['"e3"', 'string ("e3") cannot be parsed as a number'],
    ['"1E"', 'string ("1E") cannot be parsed as a number'],
    ['"  1"', 'string ("  1") cannot be parsed as a number'],
    ['"1\\n"', 'string ("1\\n") cannot be parsed as a number'],
    ['"1\\t"', 'string ("1\\t") cannot be parsed as a number'],
  ];
  for (const [literal, message] of bad) {
    assert.throws(() => outputs(`${literal} | tonumber`), runtime(message), literal);
  }
});

test('tonumber refuses anything that is not a number or a number text', () => {
  assert.throws(() => outputs('true | tonumber'), runtime('boolean (true) cannot be parsed as a number'));
  assert.throws(() => outputs('false | tonumber'), runtime('boolean (false) cannot be parsed as a number'));
  assert.throws(() => outputs('null | tonumber'), runtime('null (null) cannot be parsed as a number'));
  assert.throws(() => outputs('[] | tonumber'), runtime('array ([]) cannot be parsed as a number'));
  assert.throws(() => outputs('{} | tonumber'), runtime('object ({}) cannot be parsed as a number'));
  assert.throws(() => outputs('[1] | tonumber'), runtime('array ([1]) cannot be parsed as a number'));
  assert.throws(() => outputs('{"a": 1} | tonumber'), runtime('object ({"a":1}) cannot be parsed as a number'));
});

test('tonumber reports a string with a control character by its escaped text', () => {
  assert.deepEqual(
    outputs('"123\\u0000456" | try tonumber catch .'),
    ['string ("123\\u0000456") cannot be parsed as a number'],
  );
});

test('toboolean answers a boolean itself and the strings "true" and "false"', () => {
  assert.deepEqual(outputs('"true" | toboolean'), [true]);
  assert.deepEqual(outputs('"false" | toboolean'), [false]);
  assert.deepEqual(outputs('true | toboolean'), [true]);
  assert.deepEqual(outputs('false | toboolean'), [false]);
  assert.deepEqual(outputs('map(toboolean)', ['false', 'true', false, true]), [[false, true, false, true]]);
});

test('toboolean refuses anything else, exactly and case-sensitively', () => {
  assert.throws(() => outputs('"True" | toboolean'), runtime('string ("True") cannot be parsed as a boolean'));
  assert.throws(() => outputs('"TRUE" | toboolean'), runtime('string ("TRUE") cannot be parsed as a boolean'));
  assert.throws(() => outputs('" true" | toboolean'), runtime('string (" true") cannot be parsed as a boolean'));
  assert.throws(() => outputs('"true " | toboolean'), runtime('string ("true ") cannot be parsed as a boolean'));
  assert.throws(() => outputs('"tru" | toboolean'), runtime('string ("tru") cannot be parsed as a boolean'));
  assert.throws(() => outputs('"truee" | toboolean'), runtime('string ("truee") cannot be parsed as a boolean'));
  assert.throws(() => outputs('"1" | toboolean'), runtime('string ("1") cannot be parsed as a boolean'));
  assert.throws(() => outputs('"" | toboolean'), runtime('string ("") cannot be parsed as a boolean'));
  assert.throws(() => outputs('null | toboolean'), runtime('null (null) cannot be parsed as a boolean'));
  assert.throws(() => outputs('0 | toboolean'), runtime('number (0) cannot be parsed as a boolean'));
  assert.throws(() => outputs('1 | toboolean'), runtime('number (1) cannot be parsed as a boolean'));
  assert.throws(() => outputs('[] | toboolean'), runtime('array ([]) cannot be parsed as a boolean'));
  assert.throws(() => outputs('{} | toboolean'), runtime('object ({}) cannot be parsed as a boolean'));
});

test('toboolean reports every non-boolean of a stream, in order', () => {
  assert.deepEqual(
    outputs('.[] | try toboolean catch .', [null, 0, 'tru', 'truee', 'fals', 'falsee', [], {}]),
    [
      'null (null) cannot be parsed as a boolean',
      'number (0) cannot be parsed as a boolean',
      'string ("tru") cannot be parsed as a boolean',
      'string ("truee") cannot be parsed as a boolean',
      'string ("fals") cannot be parsed as a boolean',
      'string ("falsee") cannot be parsed as a boolean',
      'array ([]) cannot be parsed as a boolean',
      'object ({}) cannot be parsed as a boolean',
    ],
  );
  assert.deepEqual(
    outputs('"true\\u0000x", "false\\u0000" | try toboolean catch .'),
    [
      'string ("true\\u0000x") cannot be parsed as a boolean',
      'string ("false\\u0000") cannot be parsed as a boolean',
    ],
  );
});

test('tonumber inside map keeps the values that parse and drops the rest', () => {
  assert.deepEqual(
    outputs('map(try tonumber)', ['1', '2a', '3', ' 4', '5 ', '6.7', '.89', '-876', '+5.43', 21]),
    [[1, 3, 6.7, 0.89, -876, 5.43, 21]],
  );
});

test('tostring composes with map and interpolation', () => {
  assert.deepEqual(outputs('map(tostring)', [1, 'a', true, null]), [['1', 'a', 'true', 'null']]);
  assert.deepEqual(outputs('"\\(1) \\(true) \\(null)"'), ['1 true null']);
  assert.deepEqual(outputs('[.[] | tostring]', [1, 'a', true, null]), [['1', 'a', 'true', 'null']]);
});
