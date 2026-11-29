// L79-introspection: builtins answers the registry's 'name/arity' list, and have_decnum and
// have_literal_numbers answer as jq-1.8.2's standard build does.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('builtins lists the registered builtins as name/arity', () => {
  const [list] = run('builtins', null);
  assert.ok(Array.isArray(list));
  assert.ok(list.length > 10);
  for (const entry of list) {
    assert.equal(typeof entry, 'string');
    const slash = entry.lastIndexOf('/');
    assert.ok(slash > 0, entry);
    assert.match(entry.slice(slash + 1), /^\d+$/, entry);
  }
  assert.equal(new Set(list).size, list.length);
});

test('builtins names builtins from across the leaves, itself included', () => {
  const [list] = run('builtins', null);
  for (const expected of [
    'builtins/0',
    'have_decnum/0',
    'have_literal_numbers/0',
    'empty/0',
    'not/0',
    'type/0',
    'length/0',
    'add/0',
    'map/1',
    'select/1',
    'getpath/1',
    'setpath/2',
    'range/3',
    'bsearch/1',
    'keys/0',
    'to_entries/0',
  ]) {
    assert.ok(list.includes(expected), expected);
  }
});

test('builtins matches the jq test-suite properties', () => {
  assert.deepEqual(run('builtins | length > 10', null), [true]);
  assert.deepEqual(run('[builtins[] / "/" | .[1]] | any(. == "-1")', null), [false]);
  // jq.test's fourth property is all(builtins[] / "/"; .[1] | tonumber >= 0); tonumber is L48-convert,
  // unlanded at this head, and the first test here already pins every arity to /^\d+$/.
  assert.deepEqual(run('builtins | any(.[:1] == "_")', null), [false]);
});

test('builtins ignores its input and answers a fresh array each time', () => {
  const [fromNumber] = run('builtins', 42);
  const [fromObject] = run('builtins', { a: 1 });
  assert.deepEqual(fromNumber, fromObject);
  assert.notEqual(fromNumber, fromObject);
});

test('have_decnum and have_literal_numbers answer true, as in jq-1.8.2', () => {
  assert.deepEqual(run('have_decnum', null), [true]);
  assert.deepEqual(run('have_literal_numbers', null), [true]);
  assert.deepEqual(run('[have_decnum, have_literal_numbers]', 'anything'), [[true, true]]);
});
