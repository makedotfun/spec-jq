import assert from 'node:assert/strict';
import test from 'node:test';
import { jq, JqError } from '../src/index.js';

// Every expected value and message below is jq-1.8.2's own answer.

const run = (filter, input) => [...jq(filter, input)];
const plain = (value) => JSON.parse(JSON.stringify(value));

function failure(filter, input) {
  try {
    run(filter, input);
  } catch (err) {
    assert.ok(err instanceof JqError, `${filter}: ${err}`);
    return err.value;
  }
  return assert.fail(`expected a JqError from ${filter} on ${JSON.stringify(input)}`);
}

test('tostream: leaves in depth-first order, then one marker per container, innermost first', () => {
  assert.deepEqual(plain(run('[1,[2,[3,4]]] | tostream', null)), [
    [[0], 1],
    [[1, 0], 2],
    [[1, 1, 0], 3],
    [[1, 1, 1], 4],
    [[1, 1, 1]],
    [[1, 1]],
    [[1]],
  ]);
  assert.deepEqual(plain(run('[1,2] | tostream', null)), [[[0], 1], [[1], 2], [[1]]]);
  assert.deepEqual(plain(run('[[1]] | tostream', null)), [[[0, 0], 1], [[0, 0]], [[0]]]);
  assert.deepEqual(plain(run('{"a":{"b":1},"c":2} | tostream', null)), [
    [['a', 'b'], 1],
    [['a', 'b']],
    [['c'], 2],
    [['c']],
  ]);
});

test('tostream: object keys in insertion order; scalars and empty containers as one pair', () => {
  assert.deepEqual(plain(run('{"b":1,"a":2} | tostream', null)), [[['b'], 1], [['a'], 2], [['a']]]);
  assert.deepEqual(plain(run('{"a":1} | tostream', null)), [[['a'], 1], [['a']]]);
  assert.deepEqual(run('1 | tostream', null), [[[], 1]]);
  assert.deepEqual(run('null | tostream', null), [[[], null]]);
  assert.deepEqual(plain(run('[] | tostream', null)), [[[], []]]);
  assert.deepEqual(plain(run('{} | tostream', null)), [[[], {}]]);
  assert.deepEqual(plain(run('[[],1] | tostream', null)), [[[0], []], [[1], 1], [[1]]]);
  assert.deepEqual(plain(run('[1,[]] | tostream', null)), [[[0], 1], [[1], []], [[1]]]);
});

test('fromstream: the tostream roundtrip rebuilds the value', () => {
  assert.deepEqual(plain(run('[1,[2,[3,4]]] | [tostream] | fromstream(.[])', null)), [[1, [2, [3, 4]]]]);
  assert.deepEqual(plain(run('{"a":{"b":1},"c":2} | [tostream] | fromstream(.[])', null)), [
    { a: { b: 1 }, c: 2 },
  ]);
  assert.deepEqual(plain(run('[1,2] | [tostream] | fromstream(.[])', null)), [[1, 2]]);
  assert.deepEqual(plain(run('{"b":1,"a":2} | [tostream] | fromstream(.[])', null)), [{ b: 1, a: 2 }]);
  const [rebuilt] = run('{"b":1,"a":2} | [tostream] | fromstream(.[])', null);
  assert.deepEqual(Object.keys(rebuilt), ['b', 'a']);
  assert.deepEqual(run('[1,2] | tostream | fromstream(.)', null), [null]);
});

test('fromstream: only a root pair or a length-1 marker emits, and an emit resets the state', () => {
  assert.deepEqual(run('[[[0],1]] | fromstream(.[])', null), []);
  assert.deepEqual(run('[[[0],1],[[1],2]] | fromstream(.[])', null), []);
  assert.deepEqual(plain(run('[[[0],1],[[1],2],[[1]]] | fromstream(.[])', null)), [[1, 2]]);
  assert.deepEqual(plain(run('[[[0],1],[[1],2],[[0]],[[1]]] | fromstream(.[])', null)), [[1, 2], null]);
  assert.deepEqual(plain(run('[[[0],1],[[1],2],[[1]],[[0]]] | fromstream(.[])', null)), [[1, 2], null]);
  assert.deepEqual(plain(run('[[[],[1,2]]] | fromstream(.[])', null)), [[1, 2]]);
  assert.deepEqual(run('[[[],1]] | fromstream(.[])', null), [1]);
  assert.deepEqual(plain(run('[[[0],1],[[],9]] | fromstream(.[])', null)), [9]);
  assert.deepEqual(run('[[[1]]] | fromstream(.[])', null), [null]);
  assert.deepEqual(run('[[["a"]]] | fromstream(.[])', null), [null]);
  assert.deepEqual(run('[[[]]] | fromstream(.[])', null), []);
  assert.deepEqual(plain(run('[[["a"],1],[["a"]]] | fromstream(.[])', null)), [{ a: 1 }]);
  assert.deepEqual(run('[[[0],{"a":1}]] | fromstream(.[])', null), []);
  assert.deepEqual(run('[[[0],1]] | fromstream(.)', null), []);
});

test('fromstream: a slice path splices; a null path sets the root', () => {
  assert.deepEqual(run('[[[{"start":0,"end":1}], [9]]] | fromstream(.[])', null), []);
  assert.deepEqual(plain(run('[[null,1]] | fromstream(.[])', null)), [1]);
});

test('fromstream: the errors are jq-1.8.2\'s', () => {
  assert.equal(failure('[[5,1]] | fromstream(.[])', null), 'array (["x"]) and number (5) cannot be added');
  assert.equal(failure('[["a",1]] | fromstream(.[])', null), 'array (["x"]) and string ("a") cannot be added');
  assert.equal(
    failure('[[{"a":1},2]] | fromstream(.[])', null),
    'array (["x"]) and object ({"a":1}) cannot be added',
  );
  assert.equal(failure('[[true,1]] | fromstream(.[])', null), 'boolean (true) has no length');
  assert.equal(failure('[5] | fromstream(.[])', null), 'Cannot index number with number (0)');
  assert.equal(failure('["ab"] | fromstream(.[])', null), 'Cannot index string with number (0)');
  assert.equal(
    failure('[[[0],1],[[1],2],[[1,0],3]] | fromstream(.[])', null),
    'Cannot index number with number (0)',
  );
  assert.equal(
    failure('[[[{"start":0,"end":1}], 2]] | fromstream(.[])', null),
    'A slice of an array can only be assigned another array',
  );
});

test('truncate_stream: drops the first $n path components, and drops items that go empty', () => {
  assert.deepEqual(plain(run('2 | truncate_stream([1,[2,[3,4]]] | tostream)', null)), [
    [[0], 3],
    [[1], 4],
    [[1]],
  ]);
  assert.deepEqual(plain(run('1 | truncate_stream([1,[2,[3,4]]] | tostream)', null)), [
    [[0], 2],
    [[1, 0], 3],
    [[1, 1], 4],
    [[1, 1]],
    [[1]],
  ]);
  assert.deepEqual(
    plain(run('0 | truncate_stream([1,[2,[3,4]]] | tostream)', null)),
    plain(run('[1,[2,[3,4]]] | tostream', null)),
  );
  assert.deepEqual(plain(run('-1 | truncate_stream([1,[2]] | tostream)', null)), [
    [[0], 1],
    [[0], 2],
    [[0]],
    [[1]],
  ]);
  assert.deepEqual(plain(run('1.5 | truncate_stream([1,[2]] | tostream)', null)), [[[0], 2], [[0]]]);
  assert.deepEqual(run('"x" | truncate_stream([1] | tostream)', null), []);
  assert.deepEqual(run('1 | truncate_stream(tostream)', null), []);
  assert.deepEqual(run('0 | truncate_stream([[]])', null), []);
  assert.deepEqual(run('0 | truncate_stream([null])', null), []);
  assert.deepEqual(plain(run('-1 | truncate_stream([null] | .[])', null)), [[null]]);
});

test('truncate_stream: the stream runs on null, and its items must be pairs', () => {
  assert.equal(failure('0 | truncate_stream(5)', null), 'Cannot index number with number (0)');
  assert.equal(failure('0 | truncate_stream("ab")', null), 'Cannot index string with number (0)');
  assert.equal(
    failure('0 | truncate_stream([1])', null),
    'Cannot index number with object ({"start":0,"end":null})',
  );
  assert.equal(
    failure('0 | truncate_stream([[{"a":1},2]] | .[])', null),
    'Cannot index object with object ({"start":0,"end":null})',
  );
});
