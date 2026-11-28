// L12-call: calls, `name` and `name(a; b)`, `true`, `false` and `null`, name and arity resolution at compile
// time, and the builtins `empty` and `not`. Cases mirror the public examples in examples/L12-call.json that
// only need landed leaves, plus the compile-error behaviour jq 1.8.2 shows for unknown names and wrong arities.
// Outputs are compared as JSON text so object prototypes do not matter.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq, JqCompileError } from '../src/index.js';
import { Env } from '../src/core/env.js';
import { tokenize } from '../src/lexer/lexer.js';
import { parseProgram } from '../src/parser/parser.js';
import { paramScope } from '../src/eval/call.js';

function outputs(filter, input) {
  return [...jq(filter, input)];
}

function thrownName(filter, input) {
  try {
    outputs(filter, input);
  } catch (error) {
    return error.name;
  }
  return null;
}

function same(actual, expected) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected));
}

test('public examples: the three literals', () => {
  same(outputs('true', null), [true]);
  same(outputs('false', null), [false]);
  same(outputs('null', 42), [null]);
  same(outputs('true', [1]), [true]);
  same(outputs('null,1,null', 'hello'), [null, 1, null]);
});

test('empty yields nothing', () => {
  same(outputs('empty', 1), []);
  same(outputs('1, empty, 2', null), [1, 2]);
  same(outputs('empty | 1', null), []);
});

test('not negates jq truthiness', () => {
  same(outputs('not', true), [false]);
  same(outputs('not', false), [true]);
  same(outputs('not', null), [true]);
  same(outputs('not', 0), [false]);
  same(outputs('not', ''), [false]);
  same(outputs('not', []), [false]);
  same(outputs('not', {}), [false]);
  same(outputs('(true, false, null, 0) | not', null), [false, true, true, false]);
});

test('unknown names and wrong arities are compile errors', () => {
  assert.equal(thrownName('foo', null), 'JqCompileError');
  assert.equal(thrownName('foo(1;2)', null), 'JqCompileError');
  assert.equal(thrownName('not(1)', null), 'JqCompileError');
  assert.equal(thrownName('empty(1)', null), 'JqCompileError');
  assert.equal(thrownName('true(1)', null), 'JqCompileError');
  assert.equal(thrownName('empty()', null), 'JqCompileError');
});

test('the compile error is a JqCompileError, not a runtime error', () => {
  try {
    outputs('foo', null);
  } catch (error) {
    assert.equal(error instanceof JqCompileError, true);
    return;
  }
  assert.fail('foo should not compile');
});

test('paramScope binds filter params and $ params', () => {
  const scope = paramScope(Env.empty(), ['f', '$x']);
  assert.notEqual(scope.getFunc('f', 0), undefined);
  assert.notEqual(scope.getFunc('x', 0), undefined);
  assert.equal(scope.hasVar('x'), true);
  assert.equal(scope.hasVar('f'), false);
  assert.equal(scope.getFunc('f', 1), undefined);
});

test('a call parses under paramScope only when the name is bound there', () => {
  const scope = paramScope(Env.empty(), ['f']);
  parseProgram(tokenize('f'), scope);
  assert.equal(thrownName('f', null), 'JqCompileError');
  try {
    parseProgram(tokenize('foo'), Env.empty());
  } catch (error) {
    assert.equal(error.name, 'JqCompileError');
    return;
  }
  assert.fail('foo should not parse in an empty scope');
});
