import { defineBuiltin } from '../core/registry.js';
import { checkContains } from './contains.js';

function inside(contained, container) {
  return checkContains(container, contained);
}

defineBuiltin({ name: 'inside', arity: 1, fn: inside });
