// L80-debug: debug, debug(msgs) and stderr pass their input on unchanged and write nothing; debug(msgs)
// still runs msgs on the input, and an error it raises is the program's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('debug and stderr pass their input on unchanged', () => {
  assert.deepEqual(run('debug', 1), [1]);
  assert.deepEqual(run('debug', 'a'), ['a']);
  assert.deepEqual(run('debug', null), [null]);
  assert.deepEqual(run('debug', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('debug', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('stderr', 1), [1]);
  assert.deepEqual(run('stderr', 'a'), ['a']);
  assert.deepEqual(run('stderr', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('.a | debug', { a: 1 }), [1]);
  assert.deepEqual(run('debug | debug | stderr', true), [true]);
});

test('debug(msgs) passes its input on and discards what msgs gives', () => {
  assert.deepEqual(run('debug("msg")', [1, 2]), [[1, 2]]);
  assert.deepEqual(run('debug(1, 2)', 5), [5]);
  assert.deepEqual(run('debug(empty)', 5), [5]);
  assert.deepEqual(run('debug(.a)', { a: 9 }), [{ a: 9 }]);
});

test('debug(msgs) runs msgs on the input, and its errors are the program\'s', () => {
  fails('debug(error("boom"))', 5, 'boom');
  fails('debug(error(.a))', { a: 'from input' }, 'from input');
  fails('debug((., error("boom")))', 5, 'boom');
  assert.deepEqual(run('try debug(error("boom")) catch .', 5), ['boom']);
});

test('debug and stderr keep the input\'s path', () => {
  assert.deepEqual(run('[path(debug)]', 5), [[[]]]);
  assert.deepEqual(run('[path(.a | debug)]', { a: 1 }), [[['a']]]);
  assert.deepEqual(run('[path(.a | stderr)]', { a: 1 }), [[['a']]]);
});
