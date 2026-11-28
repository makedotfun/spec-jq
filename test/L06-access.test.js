// L06-access tests: `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null, against jq 1.8.2.
// A check that fails throws; a check that passes says nothing. No output is written anywhere.

import { JqCompileError, JqError, jq } from '../src/index.js';
import { indexValue, sliceValue } from '../src/eval/access.js';

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(filter, input, expected) {
  const got = [...jq(filter, input)];
  if (!same(got, expected)) throw new Error(`${filter} on ${JSON.stringify(input)} gave ${JSON.stringify(got)}, not ${JSON.stringify(expected)}`);
}

function checkError(filter, input, message) {
  const got = [];
  try {
    for (const value of jq(filter, input)) got.push(value);
  } catch (error) {
    if (!(error instanceof JqError) || error.value !== message) {
      throw new Error(`${filter} raised ${String(error.value)}, not ${message}`, { cause: error });
    }
    return;
  }
  throw new Error(`${filter} gave ${JSON.stringify(got)}, not the error ${message}`);
}

function checkCompile(filter) {
  try {
    [...jq(filter, null)];
  } catch (error) {
    if (error instanceof JqCompileError) return;
    throw new Error(`${filter} raised ${error.name}, not a compile error`, { cause: error });
  }
  throw new Error(`${filter} compiled, but jq refuses it`);
}

const cases = [
  ['.foo', { foo: 42, bar: 43 }, [42]],
  ['.foo.bar', { foo: { bar: 42 } }, [42]],
  ['.foo_bar', { foo_bar: 2 }, [2]],
  ['.missing', { a: 1 }, [null]],
  ['.foo', null, [null]],
  ['."foo"."bar"', { foo: { bar: 20 } }, [20]],
  ['."a\\(1)"', { a1: 99 }, [99]],
  ['.["foo"].bar', { foo: { bar: 42 } }, [42]],
  ['.foo[.baz]', { foo: { bar: 4 }, baz: 'bar' }, [4]],
  ['.[0]', [10, 20, 30], [10]],
  ['.[(0, 1)]', [10, 20, 30], [10, 20]],
  ['.[1, 2]', [10, 20, 30], [20, 30]],
  ['.[0:2]', [10, 20, 30], [[10, 20]]],
  ['.[1:]', [10, 20, 30], [[20, 30]]],
  ['.[:2]', [10, 20, 30], [[10, 20]]],
  ['.[0.5:2.5]', [10, 20, 30, 40], [[10, 20, 30]]],
  ['.[2:1]', [10, 20, 30], [[]]],
  ['.[0:1]', null, [null]],
  ['.[1:3]', 'héllo', ['él']],
  ['.[1:2]', 'a😀b', ['😀']],
  ['.[(0, 1):(2, 3)]', [10, 20, 30, 40], [[10, 20], [10, 20, 30], [20], [20, 30]]],
  ['(.a, .b)[0]', { a: [10, 20], b: [30, 40] }, [10, 30]],
  ['.foo?', 5, []],
  ['.["a"]?', [10, 20], []],
  ['.[0:1]?', 5, []],
  ['.a.b?', { a: 1 }, []],
  ['.a?.b', { a: { b: 2 } }, [2]],
];
for (const [filter, input, expected] of cases) check(filter, input, expected);

const errors = [
  ['.foo', 5, 'Cannot index number with string ("foo")'],
  ['.foo', [10, 20], 'Cannot index array with string ("foo")'],
  ['.foo', 'abc', 'Cannot index string with string ("foo")'],
  ['.[0]', { a: 1 }, 'Cannot index object with number (0)'],
  ['.[0]', 'abc', 'Cannot index string with number (0)'],
  ['.[0:1]', 5, 'Cannot index number with object ({"start":0,"end":1})'],
  ['.["a":1]', [10, 20], 'Array/string slice indices must be integers'],
  ['.[(1 | .a)]', [10, 20], 'Cannot index number with string ("a")'],
];
for (const [filter, input, message] of errors) checkError(filter, input, message);

for (const filter of ['.[:]', '.[ : ]', '.[1:2:3]']) checkCompile(filter);

if (indexValue({ a: 1 }, 'a') !== 1) throw new Error('indexValue missed an object key');
if (indexValue(null, 'a') !== null) throw new Error('indexValue missed a null value');
if (indexValue([10, 20], 5) !== null) throw new Error('indexValue missed an out-of-range index');
if (!same(indexValue([10, 20, 30], [20, 30]), [1])) throw new Error('indexValue missed a sub-array');
if (!same(indexValue([1, 1, 1], [1, 1]), [0, 1])) throw new Error('indexValue missed overlapping sub-arrays');
if (!same(indexValue([10, 20, 30], { start: 0, end: 1 }), [10])) throw new Error('indexValue missed an object slice key');
try {
  indexValue([10, 20], { start: 0 });
  throw new Error('indexValue accepted a slice key without an end');
} catch (error) {
  if (!(error instanceof JqError) || error.value !== 'Array/string slice indices must be integers') throw error;
}
if (!same(sliceValue('abcde', 1, 3), 'bc')) throw new Error('sliceValue missed a string slice');
if (sliceValue(null, 0, 1) !== null) throw new Error('sliceValue missed a null value');
try {
  indexValue(null, true);
  throw new Error('indexValue accepted a boolean key on null');
} catch (error) {
  if (!(error instanceof JqError) || error.value !== 'Cannot index null with boolean (true)') throw error;
}
