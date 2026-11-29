// L24-destructure: array and object patterns, their binding order and first-binding-wins rule (jq 1.8.2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const compileFails = (filter) => assert.throws(() => run(filter, null), (e) => e.name === 'JqCompileError');

test('array patterns bind by index', () => {
  assert.deepEqual(run('.[] as [$a, $b] | [$b, $a]', [[1], [1, 2, 3]]), [[null, 1], [2, 1]]);
  assert.deepEqual(run('. as $i | . as [$i] | $i', [0]), [0]);
  assert.deepEqual(run('[[1, 2], [3, 4]] as [[$a, $b], [$c, $d]] | [$a, $b, $c, $d]', null), [[1, 2, 3, 4]]);
  assert.deepEqual(run('null as [$a] | $a', null), [null]);
  assert.deepEqual(run('[] as [$a] | $a', null), [null]);
  fails('1 as [$a] | $a', null, 'Cannot index number with number (0)');
  fails('1 as [$a, $b, $c] | .', null, 'Cannot index number with number (2)');
  fails('["x", 1] as [[$a], [$b]] | .', null, 'Cannot index number with number (0)');
});

test('object patterns bind by key', () => {
  assert.deepEqual(run('. as {as: $kw, "str": $str, ("e"+"x"+"p"): $exp} | [$kw, $str, $exp]', { as: 1, exp: 3, str: 2 }), [[1, 2, 3]]);
  assert.deepEqual(run('. as {$a, $b:[$c, $d]} | [$a, $b, $c, $d]', { a: 1, b: [2, { d: 3 }] }), [[1, [2, { d: 3 }], 2, { d: 3 }]]);
  assert.deepEqual(run('{"a":1,"b":2} as {("a","b"): $x} | $x', null), [1, 2]);
  assert.deepEqual(run('{"a":1} as {(empty): $x} | $x', null), []);
  assert.deepEqual(run('null as {a: $x} | $x', null), [null]);
  assert.deepEqual(run('{"a":1} as {b: $x} | $x', null), [null]);
  assert.deepEqual(run('{"x":1} as {"\\(.x)": $v} | $v', null), [null]);
  fails('1 as {a: $x} | $x', null, 'Cannot index number with string ("a")');
  fails('{"a":1} as {"a": [$x]} | $x', null, 'Cannot index number with number (0)');
  fails('{"x":1,"a":2} as {(.x): $v} | $v', null, 'Cannot index object with number (1)');
});

test('the first binding of a name wins', () => {
  assert.deepEqual(run('[1, 2, 3] as [$a, $a, $a] | $a', null), [3]);
  assert.deepEqual(run('{"a":1,"b":2} as {a: $x, b: $x} | $x', null), [1]);
  assert.deepEqual(run('{"a":[5, 6]} as {$a: [$b, $a]} | [$a, $b]', null), [[[5, 6], 5]]);
  assert.deepEqual(run('{"a":1,"b":2} as {a: $x, ("a","b"): $x} | $x', null), [1, 1]);
  assert.deepEqual(run('[{"a":1,"b":2},{"c":3,"d":4}] as [{("a","b"): $x}, {("c","d"): $y}] | [$x, $y]', null), [[1, 3], [2, 3], [1, 4], [2, 4]]);
});

test('malformed patterns are compile errors', () => {
  compileFails('. as [] | null');
  compileFails('. as {} | null');
  compileFails('. as {(true):$foo} | $foo');
  compileFails('. as {(1+1): $x} | $x');
  compileFails('{"a":1} as {a} | .');
  compileFails('{"a":1} as {1: $x} | $x');
  compileFails('{"a":"b","b":2} as {a: $k, ($k): $v} | $v');
});

test('patterns in reduce', () => {
  assert.deepEqual(run('reduce [[1,2,10], [3,4,10]][] as [$i,$j] (0; . + $i * $j)', null), [14]);
  assert.deepEqual(run('reduce .[] as {$a} (0; . + $a)', [{ a: 1 }, { a: 2 }]), [3]);
});
