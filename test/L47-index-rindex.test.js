// L47-index-rindex: index(i) and rindex(i), defined through indices as indices | .[0] and indices | .[-1:][0].

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';
import { index, rindex } from '../src/builtins/index-rindex.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('first and last positions, or null', () => {
  assert.deepEqual(run('index("aba")', 'xababababax'), [1]);
  assert.deepEqual(run('rindex("aba")', 'xababababax'), [7]);
  assert.deepEqual(run('index("!")', 'здравствуй мир!'), [14]);
  assert.deepEqual(run('.[:rindex("x")]', '正xyz'), ['正']);
  assert.deepEqual(run('index("")', ''), [null]);
  assert.deepEqual(run('index("")', 'abc'), [null]);
  assert.deepEqual(run('index(5)', [1, 2, 1]), [null]);
  assert.deepEqual(run('rindex(1)', [1, 2, 1]), [2]);
  assert.deepEqual(run('index(1)', []), [null]);
  assert.deepEqual(run('rindex(1)', []), [null]);
  assert.equal(index([1, 2, 3], [2, 3]), 1);
  assert.equal(rindex([1, 2, 3, 2, 3], [2, 3]), 3);
});

test('through a fallthrough indices, indexed on as jq indexes it', () => {
  assert.deepEqual(run('index("a")', null), [null]);
  assert.deepEqual(run('rindex("a")', null), [null]);
  assert.equal(index({ a: [1, 2] }, 'a'), 1);
  assert.equal(rindex({ a: [1, 2] }, 'a'), 2);
  fails('index("a")', { a: 1 }, 'Cannot index number with number (0)');
  fails('rindex("a")', { a: 1 }, 'Cannot index number with object ({"start":-1,"end":null})');
  fails('index("a")', { a: 'xyz' }, 'Cannot index string with number (0)');
  fails('rindex("a")', { a: 'xyz' }, 'Cannot index string with number (0)');
  fails('rindex("a")', { a: { b: 1 } }, 'Cannot index object with object ({"start":-1,"end":null})');
});
