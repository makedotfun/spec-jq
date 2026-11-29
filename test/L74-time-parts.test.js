// L74-time-parts: gmtime and mktime, broken-down time in UTC, against jq-1.8.2's own answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('gmtime breaks an instant down, in UTC, fractions on the seconds', () => {
  const cases = [
    [0, [1970, 0, 1, 0, 0, 0, 4, 0]],
    [1425599507, [2015, 2, 5, 23, 51, 47, 4, 63]],
    [1425599507.25, [2015, 2, 5, 23, 51, 47.25, 4, 63]],
    [-1, [1969, 11, 31, 23, 59, 59, 3, 364]],
    [-1.5, [1969, 11, 31, 23, 59, 59.5, 3, 364]],
    [-0.5, [1970, 0, 1, 0, 0, 0.5, 4, 0]],
    [0.5, [1970, 0, 1, 0, 0, 0.5, 4, 0]],
    [86399.999, [1970, 0, 1, 23, 59, 59.99899999999616, 4, 0]],
    [-86399.5, [1969, 11, 31, 0, 0, 1.5, 3, 364]],
    [253402300799, [9999, 11, 31, 23, 59, 59, 5, 364]],
    [253402300800, [10000, 0, 1, 0, 0, 0, 6, 0]],
    [10000000000, [2286, 10, 20, 17, 46, 40, 6, 323]],
    [1e15, [31690708, 6, 5, 1, 46, 40, 0, 186]],
    [2147483647, [2038, 0, 19, 3, 14, 7, 2, 18]],
    [-2147483648, [1901, 11, 13, 20, 45, 52, 5, 346]],
  ];
  for (const [input, expected] of cases) assert.deepEqual(run('gmtime', input), [expected]);
  assert.deepEqual(run('gmtime[5]', 1425599507.25), [47.25]);
});

test('gmtime fails as jq does outside a number or outside glibc’s year range', () => {
  fails('gmtime', 'abc', 'gmtime() requires numeric inputs');
  fails('gmtime', null, 'gmtime() requires numeric inputs');
  fails('gmtime', true, 'gmtime() requires numeric inputs');
  fails('gmtime', [1], 'gmtime() requires numeric inputs');
  fails('gmtime', 1e17, 'error converting number of seconds since epoch to datetime');
  fails('gmtime', -1e17, 'error converting number of seconds since epoch to datetime');
  fails('gmtime', Infinity, 'error converting number of seconds since epoch to datetime');
  fails('gmtime', 67768036160140800 + 31536000, 'error converting number of seconds since epoch to datetime');
  assert.deepEqual(run('try gmtime catch .', 1e17), ['error converting number of seconds since epoch to datetime']);
});

test('gmtime prints a year past 2147483647 wrapped, as jq’s C int does', () => {
  assert.deepEqual(run('gmtime', 67768036160140800), [[-2147481749, 0, 1, 0, 0, 0, 3, 0]]);
  assert.deepEqual(run('gmtime', -67768040609740800), [[-2147481748, 0, 1, 0, 0, 0, 4, 0]]);
});

test('mktime normalises its array, missing fields as zero', () => {
  const cases = [
    [[2024, 8, 21], 1726876800],
    [[2024, 0, 1], 1704067200],
    [[2024], 1703980800],
    [[], -2209075200],
    [[1970, 0, 1, 0, 0, 0], 0],
    [[2024, 12, 1], 1735689600],
    [[2024, 0, 32], 1706745600],
    [[2024, 1, 30], 1709251200],
    [[2024, 0, 1, 25, 0, 0], 1704157200],
    [[2024.9, 0.9, 1.9, 0.9, 0.9, 0.9], 1704067200],
    [[-1.5, 0, 1], -62198755200],
    [[1969, 11, 31, 23, 59, 60], 0],
    [[2024, 0, 1, 0, 0, 0, 3, 99], 1704067200],
    [[2024, 0, 1, 0, 0, 0, 0, 0, 999], 1704067200],
    [[100000, 0, 1], 3093527980800],
    [[1e15, 0, 1], 67768036160140800],
    [[2147483647, 0, 1], 67767976201996800],
    [[-2147483648, 0, 1], -67768040609740800],
    [[2024, 2147483647, 1], 5647338234806400],
    [[2024, 0, 2147483647], 185544291081600],
    [[2024, 0, 1, 0, 0, 2147483647], 3851550847],
    [[2024, 0, 1, 0, 0, -1e10], -443416448],
  ];
  for (const [input, expected] of cases) assert.deepEqual(run('mktime', input), [expected]);
  assert.deepEqual(run('gmtime | mktime', 1425599507), [1425599507]);
  assert.deepEqual(run('mktime | gmtime', [2015, 2, 5, 23, 51, 47, 4, 63]), [[2015, 2, 5, 23, 51, 47, 4, 63]]);
});

test('mktime fails as jq does on the wrong shape, a bad field, or the instants -1 and -2', () => {
  fails('mktime', 5, 'mktime requires array inputs');
  fails('mktime', 'abc', 'mktime requires array inputs');
  fails('mktime', null, 'mktime requires array inputs');
  fails('mktime', ['a', 1, 2, 3, 4, 5, 6, 7], 'mktime requires parsed datetime inputs');
  fails('mktime', [2024, null, 1], 'mktime requires parsed datetime inputs');
  fails('mktime', [2024, true, 1], 'mktime requires parsed datetime inputs');
  fails('mktime', [2024, 0, 1, 0, 0, 0, 'a', 0], 'mktime requires parsed datetime inputs');
  fails('mktime', [1969, 11, 31, 23, 59, 59], 'invalid gmtime representation');
  fails('mktime', [1970, 0, 1, 0, 0, -1], 'invalid gmtime representation');
  fails('mktime', [1969, 11, 31, 23, 59, 58], 'mktime not supported on this platform');
  fails('mktime', [2147485547, 2147483647, 1], 'invalid gmtime representation');
  assert.deepEqual(run('try mktime catch .', ['a', 1, 2, 3, 4, 5, 6, 7]), ['mktime requires parsed datetime inputs']);
});
