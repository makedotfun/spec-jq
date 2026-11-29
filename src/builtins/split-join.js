import { JqError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { typeOf } from '../core/value.js';
import { add } from '../eval/additive.js';
import { renderText } from '../eval/basics.js';
import { entriesOf } from '../eval/iterate.js';

function split(input, separator) {
  if (typeof input !== 'string' || typeof separator !== 'string') {
    throw new JqError('split input and separator must be strings');
  }
  if (input === '') return [''];
  return separator === '' ? Array.from(input) : input.split(separator);
}

function join(input, separator) {
  const values = Array.isArray(input) ? input : entriesOf(input).map(([, value]) => value);
  let result = null;
  for (const value of values) {
    const prefix = result === null ? '' : add(result, separator);
    const kind = typeOf(value);
    const text = kind === 'number' || kind === 'boolean' ? renderText(value) : value ?? '';
    result = add(prefix, text);
  }
  return result ?? '';
}

defineBuiltin({ name: 'split', arity: 1, fn: split });
defineBuiltin({ name: 'join', arity: 1, fn: join });
