// L64-math-rounding: floor, ceil, round, trunc, rint, nearbyint, fabs, sqrt, cbrt and abs. Every expected value
// is what jq-1.8.2 answers, checked against the jq binary where the manual is silent.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const gives = (filter, input, ...outputs) => assert.deepEqual(run(filter, input), outputs);
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('floor, ceil and trunc', () => {
  gives('.[]|floor', [-1.1, 1.1, 1.9, -2, 0], -2, 1, 1, -2, 0);
  gives('.[]|ceil', [-1.1, 1.1, 1.9, -2, 0], -1, 2, 2, -2, 0);
  gives('.[]|trunc', [-1.5, 1.5, -2, 0], -1, 1, -2, 0);
  gives('floor', -0, -0);
  gives('ceil', -0, -0);
  gives('trunc', -0, -0);
  gives('1e308 * 10 | floor', null, Infinity);
  gives('1e308 * 10 | ceil', null, Infinity);
  gives('sqrt|floor', -1, NaN);
});

test('round rounds half away from zero', () => {
  gives('.[]|round', [2.5, -2.5, 0.5, -0.5, 2.4, -2.4, 2.6, 0, 1e21], 3, -3, 1, -1, 2, -2, 3, 0, 1e21);
  gives('round', -0, -0);
  gives('sqrt|round', -1, NaN);
  gives('1e308 * 10 | round', null, Infinity);
});

test('rint and nearbyint round half to even', () => {
  for (const name of ['rint', 'nearbyint']) {
    gives(`.[]|${name}`, [2.5, 3.5, -2.5, -3.5, 0.5, -0.5, 1.5, -1.5, 2.4, 2.6], 2, 4, -2, -4, 0, -0, 2, -2, 2, 3);
    gives(`.[]|${name}`, [-0.002, -0.4, 0.002, 0.4], -0, -0, 0, 0);
    gives(`${name}`, -0, -0);
    gives(`sqrt|${name}`, -1, NaN);
    gives(`1e308 * 10 | ${name}`, null, Infinity);
  }
});

test('fabs, sqrt and cbrt', () => {
  gives('.[]|fabs', [0, -0, -10, -1.1, 5.5], 0, 0, 10, 1.1, 5.5);
  gives('.[]|sqrt', [4, 9, 0, 2], 2, 3, 0, Math.sqrt(2));
  gives('sqrt', -1, NaN);
  gives('sqrt', -0, -0);
  gives('.[]|cbrt', [-8, 8, 0, 27], -2, 2, 0, 3);
  gives('cbrt', -0, -0);
  gives('sqrt|fabs', -1, NaN);
});

test('abs is if . < 0 then -. else . end', () => {
  gives('abs', 'abc', 'abc');
  gives('.[]|abs', [[1], 0, -0, -10, -1.1], [1], 0, -0, 10, 1.1);
  gives('abs|@json', {}, '{}');
  gives('map(abs)', [0, 0, -10, -1.1], [0, 0, 10, 1.1]);
  gives('sqrt|abs', -1, NaN);
  fails('abs', null, 'null (null) cannot be negated');
  fails('abs', true, 'boolean (true) cannot be negated');
  fails('abs', false, 'boolean (false) cannot be negated');
});

test('a non-number input raises number required', () => {
  for (const name of ['floor', 'ceil', 'round', 'trunc', 'rint', 'nearbyint', 'fabs', 'sqrt', 'cbrt']) {
    fails(name, 'a', 'string ("a") number required');
    fails(name, null, 'null (null) number required');
    fails(name, true, 'boolean (true) number required');
    fails(name, [1], 'array ([1]) number required');
    fails(name, {}, 'object ({}) number required');
  }
});
