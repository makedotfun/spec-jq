import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

// Spot values, each the double jq-1.8.2 answers (checked against the binary; the cases where V8's Math.*
// differs from glibc in the last bit are outside the design's cased set, DESIGN.md "Math beyond IEEE basics").
test('answers the exponential family', () => {
  assert.deepEqual(run('exp', 1), [2.718281828459045]);
  assert.deepEqual(run('exp2', 0.5), [1.4142135623730951]);
  assert.deepEqual(run('exp10', 0.5), [3.1622776601683795]);
  assert.deepEqual(run('expm1', 0.5), [0.6487212707001282]);
  assert.deepEqual(run('exp', 0), [1]);
  assert.deepEqual(run('expm1', 0), [0]);
  assert.deepEqual(run('exp', 1000), [Infinity]);
  assert.deepEqual(run('exp', -1000), [0]);
  assert.deepEqual(run('exp2', 1024), [Infinity]);
  assert.deepEqual(run('exp10', 400), [Infinity]);
});

test('answers the logarithm family', () => {
  assert.deepEqual(run('log', 1), [0]);
  assert.deepEqual(run('log2', 0.5), [-1]);
  assert.deepEqual(run('log10', 0.5), [-0.3010299956639812]);
  assert.deepEqual(run('log1p', 0.5), [0.4054651081081644]);
  assert.deepEqual(run('log', 0.5), [-0.6931471805599453]);
  assert.deepEqual(run('log', 0), [-Infinity]);
  assert.deepEqual(run('log1p', -1), [-Infinity]);
  assert.deepEqual(run('log', -1), [NaN]);
  assert.deepEqual(run('log2', -1), [NaN]);
  assert.deepEqual(run('log1p', -2), [NaN]);
  assert.deepEqual(run('log', 1.7976931348623157e308), [709.782712893384]);
});

test('answers the trigonometric family', () => {
  assert.deepEqual(run('sin', 0.5), [0.479425538604203]);
  assert.deepEqual(run('cos', 0.5), [0.8775825618903728]);
  assert.deepEqual(run('tan', 0.5), [0.5463024898437905]);
  assert.deepEqual(run('asin', 0.5), [0.5235987755982989]);
  assert.deepEqual(run('acos', 0.5), [1.0471975511965979]);
  assert.deepEqual(run('atan', 0.5), [0.4636476090008061]);
  assert.deepEqual(run('asin', 2), [NaN]);
  assert.deepEqual(run('acos', 2), [NaN]);
  assert.deepEqual(run('atan', 1), [0.7853981633974483]);
  assert.deepEqual(run('atan * 4 * 1000000|floor / 1000000', 1), [3.141592]);
});

test('answers the hyperbolic family', () => {
  assert.deepEqual(run('sinh', 0.5), [0.5210953054937474]);
  assert.deepEqual(run('cosh', 0.5), [1.1276259652063807]);
  assert.deepEqual(run('tanh', 0.5), [0.46211715726000974]);
  assert.deepEqual(run('asinh', 0.5), [0.48121182505960347]);
  assert.deepEqual(run('acosh', 1), [0]);
  assert.deepEqual(run('atanh', 0.5), [0.5493061443340548]);
  assert.deepEqual(run('acosh', 0.5), [NaN]);
  assert.deepEqual(run('atanh', 2), [NaN]);
  assert.deepEqual(run('atanh', -2), [NaN]);
  assert.deepEqual(run('atanh', 1), [Infinity]);
  assert.deepEqual(run('sinh', 1000), [Infinity]);
  assert.deepEqual(run('tanh', 1000), [1]);
  assert.deepEqual(run('tanh', -1000), [-1]);
});

test('answers the non-finite inputs as libm does', () => {
  assert.deepEqual(run('(1000 | exp) | sin', null), [NaN]);
  assert.deepEqual(run('(1000 | exp) | cos', null), [NaN]);
  assert.deepEqual(run('(1000 | exp) | atan', null), [1.5707963267948966]);
  assert.deepEqual(run('(1000 | exp) | exp', null), [Infinity]);
  assert.deepEqual(run('(1000 | exp) | log', null), [Infinity]);
  assert.deepEqual(run('(1000 | exp) | tanh', null), [1]);
  assert.deepEqual(run('(0 | log) | exp', null), [0]);
  assert.deepEqual(run('(0 | log) | atan', null), [-1.5707963267948966]);
  assert.deepEqual(run('(0 | log) | tanh', null), [-1]);
  assert.deepEqual(run('(0 | log) | expm1', null), [-1]);
  assert.deepEqual(run('(-1 | log) | sin', null), [NaN]);
  assert.deepEqual(run('(-1 | log) | exp', null), [NaN]);
  assert.deepEqual(run('(-1 | log) | log', null), [NaN]);
});

test('keeps -0 where libm does', () => {
  assert.deepEqual(run('sin', -0), [-0]);
  assert.deepEqual(run('tan', -0), [-0]);
  assert.deepEqual(run('atan', -0), [-0]);
  assert.deepEqual(run('asinh', -0), [-0]);
  assert.deepEqual(run('sinh', -0), [-0]);
  assert.deepEqual(run('tanh', -0), [-0]);
  assert.deepEqual(run('expm1', -0), [-0]);
  assert.deepEqual(run('log1p', -0), [-0]);
  assert.deepEqual(run('cos', -0), [1]);
  assert.deepEqual(run('exp', -0), [1]);
});

test('handles subnormals and the largest double', () => {
  assert.deepEqual(run('log', 5e-324), [-744.4400719213812]);
  assert.deepEqual(run('exp', 5e-324), [1]);
  assert.deepEqual(run('log10', 1e-300), [-300]);
  assert.deepEqual(run('log2', 1e-300), [-996.5784284662087]);
  assert.deepEqual(run('exp2', 1.7976931348623157e308), [Infinity]);
});

test('rejects a non-number input with jq message', () => {
  assert.throws(() => run('exp', 'aa'), (e) => e.name === 'JqError' && e.value === 'string ("aa") number required');
  assert.throws(() => run('log', null), (e) => e.name === 'JqError' && e.value === 'null (null) number required');
  assert.throws(() => run('sin', true), (e) => e.name === 'JqError' && e.value === 'boolean (true) number required');
  assert.throws(() => run('cos', [1]), (e) => e.name === 'JqError' && e.value === 'array ([1]) number required');
  assert.throws(() => run('atan', { a: 1 }), (e) => e.name === 'JqError' && e.value === 'object ({"a":1}) number required');
  assert.deepEqual(run('try exp catch .', 'aa'), ['string ("aa") number required']);
  assert.deepEqual(run('try log catch .', null), ['null (null) number required']);
});

test('gives no output on an empty input', () => {
  assert.deepEqual(run('empty | exp', null), []);
  assert.deepEqual(run('empty | (log, sin)', null), []);
  assert.deepEqual(run('[empty | exp]', null), [[]]);
});

test('composes with the rest of the language', () => {
  assert.deepEqual(run('(1.5 | exp) | log', null), [1.5]);
  assert.deepEqual(run('(0.7 | sinh) | asinh', null), [0.6999999999999998]);
  assert.deepEqual(run('(0.4 | tanh) | atanh', null), [0.4]);
  assert.deepEqual(run('[1,2,3] | map(sin)', null), [[0.8414709848078965, 0.9092974268256817, 0.1411200080598672]]);
  assert.deepEqual(run('{"a": (0.5 | exp)} | .a | log', null), [0.5]);
});
