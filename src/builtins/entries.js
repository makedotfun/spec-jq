// L38-entries (claim group G02-entries): the builtins to_entries and from_entries. Its row is in DESIGN.md
// "Leaves". jq-1.8.2's from_entries reads its key and value by two different rules, which the probes below
// pin down: the key falls back where it is null or false (jq's `//`: `.key // .Key // .name // .Name`), while
// the value is read from `value` where the entry has one at all, and from `Value` only where it has not.

import { indexValue } from '../eval/access.js';
import { entriesOf } from '../eval/iterate.js';
import { JqError } from '../core/errors.js';
import { describe, typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { hasKey, isObject, newObject, objectOf } from '../core/value.js';

// The {key, value} pairs of an object (in its own key order) or an array (with numeric keys); jq's error else.
export function toEntries(input) {
  if (Array.isArray(input)) {
    return input.map((value, key) => objectOf([['key', key], ['value', value]]));
  }
  if (isObject(input)) {
    return Object.keys(input).map((key) => objectOf([['key', key], ['value', input[key]]]));
  }
  throw typeError(input, 'has no keys');
}

// The key of one entry: `key`, `Key`, `name` or `Name`, each falling back where it is null or false. Where
// every spelling is null or false, the key is the last spelling's value (`{"Name": false}` errors on false).
function entryKey(entry) {
  let last = null;
  for (const name of ['key', 'Key', 'name', 'Name']) {
    const value = indexValue(entry, name);
    if (value !== null && value !== false) return value;
    last = value;
  }
  return last;
}

// The value of one entry: `value` where the entry has one, `Value` where it has not.
function entryValue(entry) {
  return hasKey(entry, 'value') ? indexValue(entry, 'value') : indexValue(entry, 'Value');
}

/** jq's from_entries: the object an array of {key, value} entries describes, a later key replacing an earlier one. */
export function fromEntries(input) {
  const out = newObject();
  for (const [, entry] of entriesOf(input)) {
    const key = entryKey(entry);
    if (typeof key !== 'string') throw new JqError(`Cannot use ${describe(key)} as object key`);
    out[key] = entryValue(entry);
  }
  return out;
}

defineBuiltin({ name: 'to_entries', arity: 0, fn: toEntries });
defineBuiltin({ name: 'from_entries', arity: 0, fn: fromEntries });
