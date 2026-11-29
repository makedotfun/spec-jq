// L61-bsearch: look up a target in a sorted array using jq's value order.
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { compare } from '../eval/compare.js';

function bsearch(input, target) {
  if (!Array.isArray(input)) throw typeError(input, 'cannot be searched from');

  // Search [low, high). Like jq, return the first midpoint hit, not the first duplicate.
  let low = 0;
  let high = input.length;
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    const order = compare(target, input[mid]);
    if (order === 0) return mid;
    if (order < 0) high = mid;
    else low = mid + 1;
  }
  return -1 - low;
}

defineBuiltin({ name: 'bsearch', arity: 1, fn: bsearch });
