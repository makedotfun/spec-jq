// L79-introspection: builtins is jq-1.8.2's own name/arity list in its order, and have_decnum and
// have_literal_numbers are both true, as in the decNumber build the reference answers from.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input = null) => [...jq(filter, input)];

test('builtins is jq 1.8.2\'s list of name/arity strings in its order', () => {
  const [list] = run('builtins');
  assert.ok(Array.isArray(list));
  assert.equal(list.length, 226);
  for (const entry of list) assert.match(entry, /^[^/]+\/[0-9]+$/);
  assert.equal(new Set(list).size, list.length);
  assert.equal(list[0], 'have_literal_numbers/0');
  assert.equal(list[1], 'have_decnum/0');
  assert.equal(list.at(-1), 'builtins/0');
  assert.equal(list.indexOf('inside/1'), 207);
  assert.equal(list.indexOf('ascii_upcase/0'), 211);
  assert.ok(list.every((entry) => !entry.startsWith('_')));
});

test('builtins holds the tree\'s builtins and jq\'s out-of-scope ones', () => {
  const [list] = run('builtins');
  const inTree = ['map/1', 'select/1', 'length/0', 'inside/1', 'ascii_upcase/0', 'getpath/1', 'INDEX/2', 'IN/2'];
  const outOfScope = ['input/0', 'env/0', 'now/0', 'modulemeta/0', 'halt/0'];
  for (const name of [...inTree, ...outOfScope, 'builtins/0', 'have_decnum/0', 'have_literal_numbers/0'])
    assert.ok(list.includes(name), name);
});

test('builtins is a fresh list each call', () => {
  const [first] = run('builtins');
  first[0] = 'changed/0';
  const [second] = run('builtins');
  assert.equal(second[0], 'have_literal_numbers/0');
});

test('have_decnum and have_literal_numbers are true', () => {
  assert.deepEqual(run('have_decnum'), [true]);
  assert.deepEqual(run('have_literal_numbers'), [true]);
  assert.deepEqual(run('[have_decnum, have_literal_numbers]'), [[true, true]]);
  assert.deepEqual(run('have_decnum and have_literal_numbers'), [true]);
});

test('the examples compose with the rest of the language', () => {
  assert.deepEqual(run('builtins|length > 10'), [true]);
  assert.deepEqual(run('"-1"|IN(builtins[] / "/"|.[1])'), [false]);
  assert.deepEqual(run('all(builtins[] / "/"; .[1]|tonumber >= 0)'), [true]);
  assert.deepEqual(run('builtins|any(.[:1] == "_")'), [false]);
  assert.deepEqual(run('builtins|type'), ['array']);
});
