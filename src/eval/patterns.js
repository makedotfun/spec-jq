// L24-destructure: array and object patterns after `as`, in reduce and in foreach (DESIGN.md "Patterns"). An array
// pattern binds each element by index; an object pattern reads each entry's key (a node run on the value), binds
// the `$name` of the `{$name}` forms after the entry's sub-pattern, and destructures the sub-pattern against the
// value at that key. Its row is in DESIGN.md "Leaves".

import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { destructure } from '../core/patterns.js';
import { definePattern, defineSyntax, syntaxOf } from '../core/registry.js';
import { indexValue } from './access.js';
import { constantValue } from './collections/constant.js';
import { parsePattern } from './variables.js';

function literal(value) {
  return { kind: 'Literal', value };
}

function parseArrayPattern(p) {
  const elements = [];
  for (;;) {
    elements.push(parsePattern(p));
    if (!p.accept(',')) break;
  }
  p.expect(']');
  return { kind: 'ArrayPattern', elements };
}

function parseKey(p, token) {
  if (token.type === 'ident' || token.type === 'keyword') {
    if (token.value === '$__loc__') p.fail('syntax error: unexpected $__loc__');
    return literal(token.value);
  }
  if (token.type === 'string' || (token.type === 'format' && p.at('string'))) {
    return syntaxOf('prefix', token.type)(p, token);
  }
  p.fail('syntax error: expected an object pattern key');
  return null;
}

function parseObjectEntry(p) {
  if (p.accept('(')) {
    const key = p.parseQuery();
    p.expect(')');
    p.expect(':');
    const pattern = parsePattern(p);
    const folded = constantValue(key);
    if (folded !== undefined && typeof folded !== 'string') p.fail(`Cannot use ${describe(folded)} as object key`);
    return { key, bind: null, pattern };
  }
  const token = p.next();
  if (token.type === 'binding') {
    const bind = `$${token.value}`;
    if (p.accept(':')) return { key: literal(token.value), bind, pattern: parsePattern(p) };
    return { key: literal(token.value), bind, pattern: null };
  }
  const key = parseKey(p, token);
  p.expect(':');
  return { key, bind: null, pattern: parsePattern(p) };
}

function parseObjectPattern(p) {
  const entries = [];
  for (;;) {
    entries.push(parseObjectEntry(p));
    if (!p.accept(',')) break;
  }
  p.expect('}');
  return { kind: 'ObjectPattern', entries };
}

function namesOf(pattern, out) {
  if (pattern === null || pattern === undefined) return out;
  if (pattern.kind === 'VarPattern') out.push(pattern.name);
  const subs = [...(pattern.elements ?? []), ...(pattern.entries ?? []).map((e) => e.pattern)];
  for (const sub of subs) namesOf(sub, out);
  for (const entry of pattern.entries ?? []) {
    if (typeof entry.bind === 'string') out.push(entry.bind.replace(/^\$/, ''));
  }
  return out;
}

// jq binds a pattern's variables in a fixed order — array elements right to left, object entries left to right,
// an entry's `$name` before its sub-pattern — and the first binding of a name wins; later ones are dropped (but
// their accesses still run). `bound` carries the names earlier siblings already took.
function matchValue(pattern, value, envs, bound) {
  if (pattern.kind === 'VarPattern') {
    if (bound.has(pattern.name)) return envs;
    return envs.map((e) => e.withVar(pattern.name, value));
  }
  if (pattern.kind === 'ArrayPattern') {
    const taken = new Set(bound);
    for (let i = pattern.elements.length - 1; i >= 0; i--) {
      const item = indexValue(value, i);
      envs = matchValue(pattern.elements[i], item, envs, taken);
      for (const name of namesOf(pattern.elements[i], [])) taken.add(name);
    }
    return envs;
  }
  if (pattern.kind === 'ObjectPattern') {
    const taken = new Set(bound);
    for (const entry of pattern.entries) {
      envs = matchEntry(entry, value, envs, taken);
      for (const name of namesOf({ entries: [entry] }, [])) taken.add(name);
    }
    return envs;
  }
  return envs.flatMap((e) => destructure(pattern, value, e));
}

function matchEntry(entry, value, envs, bound) {
  const out = [];
  for (const env of envs) {
    for (const keyValue of evaluate(entry.key, value, env)) {
      const boundValue = indexValue(value, keyValue);
      let cur = [env];
      const subBound = new Set(bound);
      if (entry.bind !== null) {
        const name = entry.bind.replace(/^\$/, '');
        subBound.add(name);
        if (!bound.has(name)) cur = cur.map((e) => e.withVar(name, boundValue));
      }
      if (entry.pattern !== null) cur = matchValue(entry.pattern, boundValue, cur, subBound);
      out.push(...cur);
    }
  }
  return out;
}

function matchArray(pattern, value, env) {
  return matchValue(pattern, value, [env], new Set());
}

function matchObject(pattern, value, env) {
  return matchValue(pattern, value, [env], new Set());
}

defineSyntax('pattern', '[', parseArrayPattern);
defineSyntax('pattern', '{', parseObjectPattern);
definePattern('ArrayPattern', matchArray);
definePattern('ObjectPattern', matchObject);
