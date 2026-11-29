import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

function fails(filter, input, value) {
  assert.throws(() => run(filter, input), (error) => error.name === 'JqError' && error.value === value);
  assert.deepEqual(run(`try (${filter}) catch .`, input), [value]);
}

test('split uses literal separators and retains empty fields', () => {
  assert.deepEqual(run('split(".*")', '.*é.*.*'), [['', 'é', '', '']]);
  assert.deepEqual(run('split("東京")', '東'), [['東']]);
  assert.deepEqual(run('split(",")', ''), [['']]);
});

test('split with an empty separator walks Unicode code points', () => {
  assert.deepEqual(run('split("")', 'é😀中文e\u0301'), [['é', '😀', '中', '文', 'e', '\u0301']]);
  assert.deepEqual(run('split("")', ''), [['']]);
});

test('split type errors are catchable', () => {
  const message = 'split input and separator must be strings';
  fails('split(1)', 'x', message);
  fails('split(",")', 1, message);
  fails('split(null)', [], message);
});

test('join handles separator streams, empty inputs and scalar conversions', () => {
  assert.deepEqual(run('join(",", "")', ['é', '😀']), ['é,😀', 'é😀']);
  assert.deepEqual(run('join(",")', []), ['']);
  assert.deepEqual(run('join(",")', [2, null, true, false]), ['2,,true,false']);
  assert.deepEqual(run('join(",")', { b: 'x', a: 'y' }), ['x,y']);
});

test('join reports iteration and addition errors in reduction order', () => {
  fails('join(",")', 1, 'Cannot iterate over number (1)');
  fails('join(",")', [{ a: 1 }], 'string ("") and object ({"a":1}) cannot be added');
  fails('join(",")', ['a', [2]], 'string ("a,") and array ([2]) cannot be added');
  fails('join(1)', ['a', {}], 'string ("a") and number (1) cannot be added');
});

test('join applies the separator only between values', () => {
  assert.deepEqual(run('join(1)', []), ['']);
  assert.deepEqual(run('join(1)', ['a']), ['a']);
  assert.deepEqual(run('join(null)', ['a', 'b']), ['ab']);
});
