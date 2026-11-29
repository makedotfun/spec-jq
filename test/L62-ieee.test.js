// L62-ieee: infinite, nan, isinfinite, isnan, isnormal; the predicates give false on a value that is not
// a number, and none raises.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('infinite and nan are the non-finite numbers', () => {
  assert.deepEqual(run('infinite', null), [Infinity]);
  assert.deepEqual(run('-infinite', null), [-Infinity]);
  assert.deepEqual(run('[infinite, -infinite]', null), [[Infinity, -Infinity]]);
  assert.deepEqual(run('nan', null), [NaN]);
  assert.deepEqual(run('[nan, -nan]', null), [[NaN, NaN]]);
  assert.deepEqual(run('infinite | isinfinite', null), [true]);
  assert.deepEqual(run('nan | isnan', null), [true]);
});

test('isinfinite over every kind', () => {
  assert.deepEqual(run('[0, -0, 1, -1, 1.5] | map(isinfinite)', null), [[false, false, false, false, false]]);
  assert.deepEqual(run('[infinite, -infinite, nan] | map(isinfinite)', null), [[true, true, false]]);
  assert.deepEqual(run('["x", true, false, null, [], {}, 5e-324] | map(isinfinite)', null),
    [[false, false, false, false, false, false, false]]);
});

test('isnan over every kind', () => {
  assert.deepEqual(run('[0, 1, infinite, -infinite] | map(isnan)', null), [[false, false, false, false]]);
  assert.deepEqual(run('[nan, -nan] | map(isnan)', null), [[true, true]]);
  assert.deepEqual(run('["x", true, null, [], {}] | map(isnan)', null), [[false, false, false, false, false]]);
});

test('isnormal: only normal doubles', () => {
  assert.deepEqual(run('[1, -1, 1.5, 1.7976931348623157e308] | map(isnormal)', null),
    [[true, true, true, true]]);
  assert.deepEqual(run('[0, -0] | map(isnormal)', null), [[false, false]]);
  assert.deepEqual(run('[5e-324, 1e-308] | map(isnormal)', null), [[false, false]]);
  assert.deepEqual(run('[2.2250738585072014e-308, -2.2250738585072014e-308] | map(isnormal)', null),
    [[true, true]]);
  assert.deepEqual(run('[infinite, -infinite, nan] | map(isnormal)', null), [[false, false, false]]);
  assert.deepEqual(run('["x", true, null, [], {}] | map(isnormal)', null), [[false, false, false, false, false]]);
});

test('the predicates never raise', () => {
  assert.deepEqual(run('"x" | [isinfinite, isnan, isnormal]', null), [[false, false, false]]);
  assert.deepEqual(run('{} | [isinfinite, isnan, isnormal]', null), [[false, false, false]]);
  assert.deepEqual(run('null | [isinfinite, isnan, isnormal]', null), [[false, false, false]]);
});
