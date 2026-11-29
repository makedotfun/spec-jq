// L47-index-rindex: index(i) and rindex(i) are indices(i) | .[0] and indices(i) | .[-1:][0] (jq-1.8.2
// src/builtin.jq), so the first and last positions, and jv_get's errors where indices is not an array.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('first and last positions on strings', () => {
  assert.deepEqual(run('[index("aba"), rindex("aba"), indices("aba")]', 'xababababax'), [[1, 7, [1, 3, 5, 7]]]);
  assert.deepEqual(run('[(index(","), rindex(",")), indices(",")]', 'a,bc,def,ghij,klmno'), [[1, 13, [1, 4, 8, 13]]]);
  assert.deepEqual(run('index("!")', 'здравствуй мир!'), [14]);
  assert.deepEqual(run('index("z")', 'abc'), [null]);
  assert.deepEqual(run('rindex("z")', 'abc'), [null]);
  assert.deepEqual(run('index("aa")', 'aaa'), [0]);
  assert.deepEqual(run('rindex("aa")', 'aaa'), [1]);
});

test('first and last positions on arrays', () => {
  assert.deepEqual(run('index(1)', [1, 2, 1]), [0]);
  assert.deepEqual(run('rindex(1)', [1, 2, 1]), [2]);
  assert.deepEqual(run('index(4)', [1, 2, 3]), [null]);
  assert.deepEqual(run('rindex(4)', [1, 2, 3]), [null]);
  assert.deepEqual(run('rindex("a")', [1, 2]), [null]);
});

test('the empty needle is found nowhere', () => {
  assert.deepEqual(run('index("")', ''), [null]);
  assert.deepEqual(run('index("")', 'abc'), [null]);
  assert.deepEqual(run('rindex("")', 'abc'), [null]);
  assert.deepEqual(run('index([])', [1, 2]), [null]);
  assert.deepEqual(run('rindex([])', [1, 2]), [null]);
});

test('compositions', () => {
  assert.deepEqual(run('.[:rindex("x")]', '正xyz'), ['正']);
  assert.deepEqual(run('[(index(",", "|"), rindex(",", "|")), indices(",", "|")]', 'a,b|c,d,e||f,g,h,|,|,i,j'), [[1, 3, 22, 19, [1, 5, 7, 12, 14, 16, 18, 20, 22], [3, 9, 10, 17, 19]]]);
});

test('null input answers null, object input answers through jv_get', () => {
  assert.deepEqual(run('index("a")', null), [null]);
  assert.deepEqual(run('rindex("a")', null), [null]);
  assert.deepEqual(run('index("b")', { a: 1 }), [null]);
  assert.deepEqual(run('index("a")', { a: [9, 8] }), [9]);
  assert.deepEqual(run('rindex("a")', { a: [9, 8] }), [8]);
  assert.deepEqual(run('index("a")', { a: null }), [null]);
  fails('index("a")', { a: 1 }, 'Cannot index number with number (0)');
  fails('rindex("a")', { a: 1 }, 'Cannot index number with object ({"start":-1,"end":null})');
  fails('index("a")', { a: 'xyz' }, 'Cannot index string with number (0)');
  fails('rindex("a")', { a: 'xyz' }, 'Cannot index string with number (0)');
  fails('index("a")', { a: true }, 'Cannot index boolean with number (0)');
  fails('index(1)', 5, 'Cannot index number with number (1)');
  fails('index(1)', 'abc', 'Cannot index string with number (1)');
});
