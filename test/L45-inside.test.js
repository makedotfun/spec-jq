import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('strings are contained as substrings', () => {
  assert.deepEqual(run('inside("abcd")', 'abc'), [true]);
  assert.deepEqual(run('inside("abc")', 'abcd'), [false]);
  assert.deepEqual(run('inside("")', 'abc'), [false]);
  assert.deepEqual(run('inside("abc")', ''), [true]);
  assert.deepEqual(run('inside("ABC")', 'abc'), [false]);
  assert.deepEqual(run('inside(" café ")', 'é'), [true]);
  assert.deepEqual(run('inside("x😀y")', '😀'), [true]);
  assert.deepEqual(run('inside("ab\\u0000cd")', '\u0000'), [true]);
});

test('arrays match every element recursively, in any order', () => {
  assert.deepEqual(run('inside([1,2,3])', [1, 2]), [true]);
  assert.deepEqual(run('inside([1,2,3])', [3, 1]), [true]);
  assert.deepEqual(run('inside([1,2,3])', [4]), [false]);
  assert.deepEqual(run('inside([1,2,3])', [1, 4]), [false]);
  assert.deepEqual(run('inside([1])', []), [true]);
  assert.deepEqual(run('inside([])', [1]), [false]);
  assert.deepEqual(run('inside([[1,2,3]])', [[1, 2]]), [true]);
  assert.deepEqual(run('inside([["foobar","foobaz"]])', [['baz', 'bar']]), [true]);
  assert.deepEqual(run('inside([1,2,3,[4]])', [2, [4]]), [true]);
  assert.deepEqual(run('inside([1,2,3,[4]])', [2, [5]]), [false]);
});

test('objects match every key recursively', () => {
  assert.deepEqual(run('inside({foo:12,bar:13})', { foo: 12 }), [true]);
  assert.deepEqual(run('inside({foo:12})', {}), [true]);
  assert.deepEqual(run('inside({foo:12,bar:13})', { baz: 14 }), [false]);
  assert.deepEqual(run('inside({a:{b:1,c:2}})', { a: { b: 1 } }), [true]);
  assert.deepEqual(run('inside({foo:{baz:12,blap:{bar:13}},bar:14})', { bar: 14, foo: { blap: {} } }), [true]);
  assert.deepEqual(run('inside({foo:{baz:12,blap:{bar:13}},bar:14})', { bar: 14, foo: { blap: { bar: 14 } } }), [false]);
});

test('scalars of the same kind are contained only when equal', () => {
  assert.deepEqual(run('inside(null)', null), [true]);
  assert.deepEqual(run('inside(true)', true), [true]);
  assert.deepEqual(run('inside(false)', false), [true]);
  assert.deepEqual(run('inside(3)', 3), [true]);
  assert.deepEqual(run('inside(3)', 2), [false]);
  assert.deepEqual(run('inside(1.5)', 1.5), [true]);
});

test('different kinds raise the containment error with reversed operands', () => {
  const message = 'number (1) and string ("a") cannot have their containment checked';
  assert.deepEqual(run('try inside(1) catch .', 'a'), [message]);
  assert.deepEqual(run('try inside([1]) catch .', 1), ['array ([1]) and number (1) cannot have their containment checked']);
  assert.deepEqual(run('try inside(null) catch .', 'a'), ['null (null) and string ("a") cannot have their containment checked']);
  assert.deepEqual(run('try inside(false) catch .', true), ['boolean (false) and boolean (true) cannot have their containment checked']);
  assert.throws(() => run('inside(1)', 'a'), (e) => e.name === 'JqError' && e.value === message);
});

test('the argument is a generator and its errors propagate', () => {
  assert.deepEqual(run('inside([1],[1,2])', [1]), [true, true]);
  assert.deepEqual(run('try inside(1,[1]) catch .', [1]), ['number (1) and array ([1]) cannot have their containment checked']);
  assert.deepEqual(run('try inside(error("arg"),[1]) catch .', [1]), ['arg']);
  assert.deepEqual(run('try (error("in") | inside(1)) catch .', null), ['in']);
});

test('inside is contains with the operands reversed', () => {
  const pairs = [
    ['abc', 'abcd'],
    [[1, 2], [3, 1, 2]],
    [{ a: { b: 1 } }, { a: { b: 1, c: 2 } }],
    [null, null],
    [false, false],
  ];
  for (const [inner, outer] of pairs) {
    const filter = `[(${JSON.stringify(inner)} | inside(${JSON.stringify(outer)})), (${JSON.stringify(outer)} | contains(${JSON.stringify(inner)}))]`;
    const [inAnswer, containsAnswer] = run(filter, null)[0];
    assert.equal(inAnswer, containsAnswer);
  }
});
