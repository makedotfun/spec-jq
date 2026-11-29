// L47-index-rindex (claim group G05-indices): the builtins index(i) and rindex(i). Its row is in DESIGN.md
// "Leaves". jq 1.8.2's builtin.jq definitions through indices: the first and the last of `indices(i)`, or null
// when there is none. The bodies are jq source, compiled once by L12-call with only builtins in scope, so `.[0]`
// and `.[-1:]` are L06-access's indexing: a null result stays null, and a non-array result (an object indexed by
// its key) raises exactly what indexing it raises.

import { defineBuiltin } from '../core/registry.js';

defineBuiltin({ name: 'index', arity: 1, params: ['$i'], body: 'indices($i) | .[0]' });
defineBuiltin({ name: 'rindex', arity: 1, params: ['$i'], body: 'indices($i) | .[-1:][0]' });
