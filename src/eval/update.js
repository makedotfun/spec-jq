// L29-update: update-assignment and map_values, following jq 1.8.2's path updates.

import { evaluate } from '../core/eval.js';
import { defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { deletePaths, setPath } from './setpath.js';
import { getPath, pathsOf } from './paths.js';
import { entriesOf } from './iterate.js';
import { isObject, newObject } from '../core/value.js';

function parseUpdate(p, left, token) {
  return { kind: 'Update', left, right: p.parseRight(token) };
}

function* update(node, input, env) {
  let out = input;
  const deletions = [];
  for (const path of pathsOf(node.left, input, env)) {
    let first;
    let hasFirst = false;
    for (const value of evaluate(node.right, getPath(out, path), env)) {
      first = value;
      hasFirst = true;
      break;
    }
    if (hasFirst) out = setPath(out, path, first);
    else deletions.push(path);
  }
  yield deletePaths(out, deletions);
}

function* mapValues(input, [filter]) {
  const out = Array.isArray(input) ? [] : newObject();
  for (const [key, value] of entriesOf(input)) {
    let first;
    let hasFirst = false;
    for (const result of evaluate(filter.node, value, filter.env)) {
      first = result;
      hasFirst = true;
      break;
    }
    if (hasFirst) {
      if (Array.isArray(out)) out.push(first);
      else out[key] = first;
    }
  }
  yield out;
}

defineSyntax('infix', '|=', parseUpdate);
defineNode('Update', update);
defineBuiltin({ name: 'map_values', arity: 1, gen: mapValues });
