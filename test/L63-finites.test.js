// L63-finites: isfinite, finites, normals; isfinite(nan) is true, and finites and normals select their
// input through the predicate (they do not map over an array).

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('isfinite: every number but an infinity, and nothing else', () => {
  assert.deepEqual(run('[0, -0, 1, -1, 1.5, 5e-324] | map(isfinite)', null),
    [[true, true, true, true, true, true]]);
  assert.deepEqual(run('[nan, -nan] | map(isfinite)', null), [[true, true]]);
  assert.deepEqual(run('[infinite, -infinite] | map(isfinite)', null), [[false, false]]);
  assert.deepEqual(run('["x", true, false, null, [], {}, 1] | map(isfinite)', null),
    [[false, false, false, false, false, false, true]]);
});

test('finites keeps its input when finite, else no output', () => {
  assert.deepEqual(run('1 | finites', null), [1]);
  assert.deepEqual(run('0 | finites', null), [0]);
  assert.deepEqual(run('-0 | finites', null), [-0]);
  assert.deepEqual(run('5e-324 | finites', null), [5e-324]);
  assert.deepEqual(run('nan | finites', null), [NaN]);
  assert.deepEqual(run('infinite | finites', null), []);
  assert.deepEqual(run('-infinite | finites', null), []);
  assert.deepEqual(run('"x" | finites', null), []);
  assert.deepEqual(run('true | finites', null), []);
  assert.deepEqual(run('null | finites', null), []);
  assert.deepEqual(run('[1, 2] | finites', null), []);
  assert.deepEqual(run('{"a": 1} | finites', null), []);
});

test('normals keeps its input when normal, else no output', () => {
  assert.deepEqual(run('1 | normals', null), [1]);
  assert.deepEqual(run('-1.5 | normals', null), [-1.5]);
  assert.deepEqual(run('2.2250738585072014e-308 | normals', null), [2.2250738585072014e-308]);
  assert.deepEqual(run('0 | normals', null), []);
  assert.deepEqual(run('-0 | normals', null), []);
  assert.deepEqual(run('5e-324 | normals', null), []);
  assert.deepEqual(run('1e-308 | normals', null), []);
  assert.deepEqual(run('nan | normals', null), []);
  assert.deepEqual(run('infinite | normals', null), []);
  assert.deepEqual(run('"x" | normals', null), []);
  assert.deepEqual(run('[1] | normals', null), []);
});

test('finites and normals over a stream, through map', () => {
  assert.deepEqual(run('[1, nan, infinite, "x", null, 0] | map(finites)', null), [[1, NaN, 0]]);
  assert.deepEqual(run('[1, 0, 5e-324, nan, infinite] | map(normals)', null), [[1]]);
  assert.deepEqual(run('[1, nan, infinite] | map(isfinite)', null), [[true, true, false]]);
});
