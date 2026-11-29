import { JqError } from '../core/errors.js';
import { describe, typeError, typeError2 } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { isObject, typeOf } from '../core/value.js';

function values(input) {
  if (Array.isArray(input)) return input;
  if (isObject(input)) return Object.values(input);
  throw new JqError(`Cannot iterate over ${describe(input)}`);
}

function flattenToDepth(input, depth) {
  const output = [];
  const stack = [{ items: values(input), offset: 0, depth }];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.offset === frame.items.length) {
      stack.pop();
      continue;
    }

    const item = frame.items[frame.offset];
    frame.offset += 1;
    if (Array.isArray(item) && frame.depth !== 0) {
      if (typeof frame.depth !== 'number') throw typeError2(frame.depth, 1, 'cannot be subtracted');
      stack.push({ items: item, offset: 0, depth: frame.depth - 1 });
    } else {
      output.push(item);
    }
  }

  return output;
}

function flatten(input) {
  return flattenToDepth(input, -1);
}

function flattenDepth(input, depth) {
  if (depth === null || typeof depth === 'boolean' || (typeof depth === 'number' && depth < 0)) {
    throw new JqError('flatten depth must not be negative');
  }
  return flattenToDepth(input, depth);
}

function reverse(input) {
  if (Array.isArray(input)) return input.slice().reverse();
  if (input === null) return [];
  if (typeof input === 'boolean') throw typeError(input, 'has no length');
  if (typeof input === 'number' && !(Math.abs(input) > 0)) return [];
  if (typeof input === 'string' && input.length === 0) return [];
  if (isObject(input) && Object.keys(input).length === 0) return [];
  throw new JqError(`Cannot index ${typeOf(input)} with number`);
}

defineBuiltin({ name: 'flatten', arity: 0, fn: flatten });
defineBuiltin({ name: 'flatten', arity: 1, fn: flattenDepth });
defineBuiltin({ name: 'reverse', arity: 0, fn: reverse });
