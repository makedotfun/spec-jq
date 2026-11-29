// L47-index-rindex: index(x) and rindex(x), the first and the last of indices(x), or null when there is none.
// The public examples (examples/L47-index-rindex.json) are run by tools/run.mjs; these tests cover the edges
// the examples do not: empty needles, multibyte code points, the object and null fallbacks, and the error
// messages (probed on jq 1.8.2: index is indices | .[0], rindex is indices | .[-1:][0]).

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('first and last, or null when absent', () => {
  assert.deepEqual(run('index("b")', 'abc'), [1]);
  assert.deepEqual(run('rindex("b")', 'abc'), [1]);
  assert.deepEqual(run('index("z")', 'abc'), [null]);
  assert.deepEqual(run('rindex("z")', 'abc'), [null]);
  assert.deepEqual(run('[index("aba"), rindex("aba"), indices("aba")]', 'xababababax'), [[1, 7, [1, 3, 5, 7]]]);
  assert.deepEqual(run('index("aa")', 'aaa'), [0]);
  assert.deepEqual(run('rindex("aa")', 'aaa'), [1]);
  assert.deepEqual(run('index(1)', [1, 2, 1]), [0]);
  assert.deepEqual(run('rindex(1)', [1, 2, 1]), [2]);
  assert.deepEqual(run('index(3)', [1, 2]), [null]);
  assert.deepEqual(run('index([1, 2])', [0, 1, 2, 1, 2]), [1]);
  assert.deepEqual(run('rindex([1, 2])', [0, 1, 2, 1, 2]), [3]);
});

test('an empty needle is never found', () => {
  assert.deepEqual(run('index("")', 'abc'), [null]);
  assert.deepEqual(run('rindex("")', 'abc'), [null]);
  assert.deepEqual(run('index("")', ''), [null]);
});

test('offsets are code points, and a slice may take rindex', () => {
  assert.deepEqual(run('index("!")', 'здравствуй мир!'), [14]);
  assert.deepEqual(run('.[:rindex("x")]', '正xyz'), ['正']);
  assert.deepEqual(run('index("😀")', '😀x😀'), [0]);
  assert.deepEqual(run('rindex("😀")', '😀x😀'), [2]);
});

test('objects and null: the input indexed by the argument, then .[0] or .[-1:][0]', () => {
  assert.deepEqual(run('index("a")', {}), [null]);
  assert.deepEqual(run('rindex("a")', {}), [null]);
  assert.deepEqual(run('index(1)', null), [null]);
  assert.deepEqual(run('rindex(1)', null), [null]);
  fails('index("a")', { a: 1 }, 'Cannot index number with number (0)');
  fails('rindex("a")', { a: 1 }, 'Cannot index number with object ({"start":-1,"end":null})');
  fails('index(1)', 1, 'Cannot index number with number (1)');
  fails('index(1)', 'abc', 'Cannot index string with number (1)');
});

test('one output per output of the argument', () => {
  assert.deepEqual(run('index(1, 2)', [1, 2, 1]), [0, 1]);
  assert.deepEqual(run('rindex(1, 2)', [1, 2, 1]), [2, 1]);
});
