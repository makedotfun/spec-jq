// L12-call: tests of calls, the literal identifiers, compile-time name and arity resolution, the three builtin
// forms and paramScope. Run with `node --test test/L12-call.test.js`. The spec_* builtins are registered only in
// this process, to exercise the calling conventions of DESIGN.md "Builtins" directly: no landed leaf's builtin
// is implemented yet, so a call to one can only be checked to reach its stub.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Env } from '../src/core/env.js';
import { evaluate } from '../src/core/eval.js';
import { defineBuiltin } from '../src/core/registry.js';
import { jq } from '../src/index.js';
import { paramScope } from '../src/eval/call.js';

defineBuiltin({ name: 'spec_pair', arity: 2, fn: (_input, a, b) => [a, b] });
defineBuiltin({
  name: 'spec_once',
  arity: 1,
  gen: function* (input, args) {
    yield* evaluate(args[0].node, input, args[0].env);
  },
});
defineBuiltin({ name: 'spec_id', arity: 0, params: [], body: '.' });
defineBuiltin({ name: 'spec_apply', arity: 1, params: ['f'], body: 'f' });
defineBuiltin({ name: 'spec_twice', arity: 1, params: ['f'], body: 'f, f' });

const run = (filter, input) => [...jq(filter, input)];
const compileError = (filter) => assert.throws(() => jq(filter, null), { name: 'JqCompileError' });
const runtimeError = (filter, input) =>
  assert.throws(() => run(filter, input), { name: 'JqError' });

test('the literal identifiers, on inputs of every type', () => {
  for (const input of [null, false, 0, 's', [], {}]) {
    assert.deepEqual(run('true', input), [true]);
    assert.deepEqual(run('false', input), [false]);
    assert.deepEqual(run('null', input), [null]);
  }
  assert.deepEqual(run('null, 1, null', 'hello'), [null, 1, null]);
});

test('not: only false and null are falsy', () => {
  const cases = [
    [null, true], [false, true], [true, false], [0, false], [1, false],
    ['', false], ['x', false], [[], false], [[0], false], [{}, false],
  ];
  for (const [input, want] of cases) assert.deepEqual(run('not', input), [want]);
  assert.deepEqual(run('(true, false) | not', null), [false, true]);
});

test('empty: no outputs, and nothing downstream of it runs', () => {
  assert.deepEqual(run('empty', 1), []);
  assert.deepEqual(run('1, empty, 2, empty', null), [1, 2]);
  assert.deepEqual(run('empty | 1', 5), []);
  assert.deepEqual(run('"\\(empty)"', 1), []);
});

test('names and arities resolve at compile time, before any output', () => {
  for (const filter of ['nosuchfn', 'length(1)', 'f()', 'true(1)', 'null()', 'empty(1)', 'not(1; 2)', 'a::b']) {
    compileError(filter);
  }
  compileError('1, nosuchfn');
});

test('a call reaches the stub of the leaf that owns the builtin', () => {
  assert.throws(() => run('keys', {}), { name: 'JqError', message: 'spec-jq: not implemented: L19-keys-has' });
  runtimeError('isempty(.)', []);
  runtimeError('limit(0; 1)', null);
});

test('an fn builtin is called once per argCombos tuple, the first argument fastest', () => {
  assert.deepEqual(run('spec_pair(1, 2; 3, 4)', null), [[1, 3], [2, 3], [1, 4], [2, 4]]);
  assert.deepEqual(run('spec_pair(.; .)', 9), [[9, 9]]);
});

test('a gen builtin receives its arguments as closures', () => {
  assert.deepEqual(run('spec_once(1, 2)', null), [1, 2]);
  assert.deepEqual(run('spec_once(empty)', null), []);
  assert.deepEqual(run('. | spec_once(.)', [3]), [[3]]);
});

test('a jq-source builtin is compiled once and called as a def', () => {
  assert.equal(JSON.stringify(run('spec_id', { a: 1 })), '[{"a":1}]');
  assert.deepEqual(run('spec_apply(.)', 'x'), ['x']);
  assert.deepEqual(run('spec_apply(empty)', 'x'), []);
  assert.deepEqual(run('spec_twice(1, 2)', null), [1, 2, 1, 2]);
  assert.deepEqual(run('spec_apply(spec_id)', 7), [7]);
});

test('paramScope binds each parameter as a filter, and a $ one as a variable too', () => {
  const scope = paramScope(Env.empty(), ['f', '$x']);
  assert.notEqual(scope.getFunc('f', 0), undefined);
  assert.notEqual(scope.getFunc('x', 0), undefined);
  assert.equal(scope.hasVar('x'), true);
  assert.equal(scope.hasVar('f'), false);
  assert.equal(scope.getFunc('f', 1), undefined);
});
