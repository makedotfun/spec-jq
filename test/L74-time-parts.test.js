// L74-time-parts: gmtime and mktime, broken-down time in UTC, and jq's messages for bad inputs
// and the two instants timegm cannot tell from its failure.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('gmtime breaks an instant down in UTC', () => {
  assert.deepEqual(run('gmtime', 0), [[1970, 0, 1, 0, 0, 0, 4, 0]]);
  assert.deepEqual(run('gmtime', 1425599507), [[2015, 2, 5, 23, 51, 47, 4, 63]]);
  assert.deepEqual(run('gmtime', -1), [[1969, 11, 31, 23, 59, 59, 3, 364]]);
  assert.deepEqual(run('gmtime', 951782400), [[2000, 1, 29, 0, 0, 0, 2, 59]]);
  assert.deepEqual(run('gmtime', 253402300799), [[9999, 11, 31, 23, 59, 59, 5, 364]]);
  assert.deepEqual(run('gmtime', 253402300800), [[10000, 0, 1, 0, 0, 0, 6, 0]]);
  assert.deepEqual(run('gmtime', -62167219200), [[0, 0, 1, 0, 0, 0, 6, 0]]);
});

test('gmtime truncates toward zero and keeps the fraction on the seconds', () => {
  assert.deepEqual(run('gmtime[5]', 1425599507.25), [47.25]);
  assert.deepEqual(run('gmtime', -0.5), [[1970, 0, 1, 0, 0, 0.5, 4, 0]]);
  assert.deepEqual(run('gmtime', -1.5), [[1969, 11, 31, 23, 59, 59.5, 3, 364]]);
  assert.deepEqual(run('gmtime', 0.5), [[1970, 0, 1, 0, 0, 0.5, 4, 0]]);
});

test('gmtime errors on a non-number and on a year outside the int range', () => {
  fails('gmtime', 'a', 'gmtime() requires numeric inputs');
  fails('gmtime', null, 'gmtime() requires numeric inputs');
  fails('gmtime', 1e30, 'error converting number of seconds since epoch to datetime');
  assert.deepEqual(run('try gmtime catch .', 'a'), ['gmtime() requires numeric inputs']);
});

test('mktime turns a broken-down time into seconds', () => {
  assert.deepEqual(run('mktime', [2024, 8, 21]), [1726876800]);
  assert.deepEqual(run('mktime', []), [-2209075200]);
  assert.deepEqual(run('mktime', [1970, 0, 1]), [0]);
  assert.deepEqual(run('mktime', [0, 0, 1]), [-62167219200]);
  assert.deepEqual(run('mktime', [2024]), [1703980800]);
});

test('mktime normalises out-of-range and fractional fields', () => {
  assert.deepEqual(run('mktime', [2024, 12, 1]), [1735689600]);
  assert.deepEqual(run('mktime', [2024, 0, 0]), [1703980800]);
  assert.deepEqual(run('mktime', [2024, 8, 21, 25, 61, 61]), [1726970521]);
  assert.deepEqual(run('mktime', [2024, 8, 21, -1, -1, -1]), [1726873139]);
  assert.deepEqual(run('mktime', [2024.9, 8.9, 21.9]), [1726876800]);
  assert.deepEqual(run('mktime', [2024, 8, 21, 0, 0, 0, 99, 99, 99, 99]), [1726876800]);
  assert.deepEqual(run('mktime', [2024, 1, 29]), [1709164800]);
  assert.deepEqual(run('mktime', [2023, 1, 29]), [1677628800]);
});

test('mktime clamps a year outside the int range', () => {
  assert.deepEqual(run('mktime', [2147485547, 0, 1]), [67768036160140800]);
  assert.deepEqual(run('mktime', [2147485600, 0, 1]), [67768036160140800]);
  assert.deepEqual(run('mktime', [-2147481748, 0, 1]), [-67768040609740800]);
  assert.deepEqual(run('mktime', [-2147481800, 0, 1]), [-67768040609740800]);
});

test('mktime errors on a bad input and on the -1 and -2 instants', () => {
  fails('mktime', 'a', 'mktime requires array inputs');
  fails('mktime', 123, 'mktime requires array inputs');
  fails('mktime', ['a', 1, 2, 3, 4, 5, 6, 7], 'mktime requires parsed datetime inputs');
  fails('mktime', [2024, null, 21], 'mktime requires parsed datetime inputs');
  fails('mktime', [1969, 11, 31, 23, 59, 59], 'invalid gmtime representation');
  fails('mktime', [1969, 11, 31, 23, 59, 58], 'mktime not supported on this platform');
  assert.deepEqual(run('mktime', [1969, 11, 31, 23, 59, 57]), [-3]);
  assert.deepEqual(run('try mktime catch .', ['a', 1, 2, 3, 4, 5, 6, 7]), ['mktime requires parsed datetime inputs']);
});

test('gmtime and mktime round-trip', () => {
  assert.deepEqual(run('gmtime | mktime', 1425599507), [1425599507]);
  assert.deepEqual(run('gmtime | mktime', 0), [0]);
  assert.deepEqual(run('mktime | gmtime', [2024, 8, 21, 13, 45, 30]), [[2024, 8, 21, 13, 45, 30, 6, 264]]);
});

test('the -1 round-trip fails in jq itself, and so does ours', () => {
  fails('gmtime | mktime', -1, 'invalid gmtime representation');
  assert.deepEqual(run('try (gmtime | mktime) catch .', -1), ['invalid gmtime representation']);
});
