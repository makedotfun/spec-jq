// G02-entries: jq's reversible key/value entry representation.

import { JqError } from '../core/errors.js';
import { describe } from '../core/messages.js';
import { builtinOf, defineBuiltin } from '../core/registry.js';
import { isObject, newObject, truthy } from '../core/value.js';
import { indexValue } from '../eval/access.js';

export function toEntries(input) {
  return builtinOf('keys_unsorted', 0).fn(input).map((key) => {
    const pair = newObject();
    pair.key = key;
    pair.value = indexValue(input, key);
    return pair;
  });
}

function entryKey(item) {
  for (const name of ['key', 'Key', 'name', 'Name']) {
    const value = indexValue(item, name);
    if (truthy(value)) return value;
  }
  return null;
}

function entryValue(item) {
  const hasValue = builtinOf('has', 1).fn(item, 'value');
  return indexValue(item, hasValue ? 'value' : 'Value');
}

export function fromEntries(input) {
  if (!Array.isArray(input) && !isObject(input)) {
    throw new JqError(`Cannot iterate over ${describe(input)}`);
  }
  const out = newObject();
  for (const item of Object.values(input)) {
    const key = entryKey(item);
    if (typeof key !== 'string') throw new JqError(`Cannot use ${describe(key)} as object key`);
    out[key] = entryValue(item);
  }
  return out;
}

defineBuiltin({ name: 'to_entries', arity: 0, fn: toEntries });
defineBuiltin({ name: 'from_entries', arity: 0, fn: fromEntries });
