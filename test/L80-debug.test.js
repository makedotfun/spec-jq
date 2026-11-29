// L80-debug: debug, debug(msgs) and stderr pass the input on; debug(msgs) runs msgs for its effects and its error is
// the program's. Every expectation checked against jq-1.8.2.

import { test } from 'node:test';
import assert from 'node:assert';
import { jq } from '../src/index.js';

const run = (filter, input = null) => [...jq(filter, input)];

test('debug and stderr pass the input on unchanged', () => {
  assert.deepEqual(run('debug', 1), [1]);
  assert.deepEqual(run('debug', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('debug', null), [null]);
  assert.deepEqual(run('stderr', 'x'), ['x']);
  assert.deepEqual(run('stderr', { a: 1 }), [{ a: 1 }]);
});

test('each passes the input on once, so a caller can chain them', () => {
  assert.deepEqual(run('debug|debug', 4), [4]);
  assert.deepEqual(run('[debug]', 5), [[5]]);
  assert.deepEqual(run('. as $x|debug("m")|$x', [3]), [[3]]);
});

test('debug(msgs) evaluates msgs but its outputs are not passed on', () => {
  assert.deepEqual(run('debug(.a)', { a: 5 }), [{ a: 5 }]);
  assert.deepEqual(run('debug(1,2)', 9), [9]);
  assert.deepEqual(run('debug("hi")', 7), [7]);
});

test('debug(empty) passes the input on, since an empty msgs raises nothing', () => {
  assert.deepEqual(run('debug(empty)', 9), [9]);
});

test('an error msgs raises is the program\'s error, and the input is not passed on', () => {
  const seen = [];
  assert.throws(() => {
    for (const v of jq('debug(error("boom"))', 9)) seen.push(v);
  }, (e) => e.name === 'JqError' && e.value === 'boom');
  assert.deepEqual(seen, []);
});
