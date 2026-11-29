// L08-collections: construction, arrays `[...]` and objects `{...}` with every key form jq takes (DESIGN.md
// "Leaves"). An array collects every output of its body. An object multiplies out its entries in jq's order, the
// first entry outermost and a key's outputs outermost in its entry, a later key replacing an earlier one in place.
// A `(query)` key that is a constant but not a string is a compile error; any other non-string key raises
// `Cannot use <type> (<value>) as object key` when it runs. A shorthand (`{a}`, `{"a"}`, `{$a}`) reads its key
// once: `{"\(1,2)"}` is two objects, not four.

import { JqCompileError, JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax, operatorOf } from '../core/registry.js';
import { newObject, typeOf } from '../core/value.js';
import { indexValue } from './access.js';
import { parseTemplate } from './basics.js';
import { varNotDefined } from './variables.js';

// A constant node and its value, or null when the node is no constant (DESIGN.md "The parser"): a Literal, a
// Template with no interpolation, a constant with `.` piped into or out of it, a Binary of constants whose
// operator does not raise, `[]` or an array of constants joined by a left-nested `,`, an object whose every key
// and value is a constant and every key a string.
export function constantOf(node) {
  switch (node.kind) {
    case 'Literal':
      return { value: node.value };
    case 'Template': {
      if (node.parts.some((part) => typeof part !== 'string')) return null;
      return { value: node.parts.join('') };
    }
    case 'Pipe': {
      if (node.left.kind === 'Identity') return constantOf(node.right);
      if (node.right.kind === 'Identity') return constantOf(node.left);
      return null;
    }
    case 'Binary': {
      const left = constantOf(node.left);
      const right = constantOf(node.right);
      if (left === null || right === null) return null;
      const op = operatorOf(node.op);
      if (op === undefined) return null;
      try {
        return { value: op(left.value, right.value) };
      } catch {
        return null;
      }
    }
    case 'ArrayCons':
      return constantArray(node.body);
    case 'ObjectCons': {
      const out = newObject();
      for (const entry of node.entries) {
        const key = constantOf(entry.key);
        const value = constantOf(entry.value);
        if (key === null || typeof key.value !== 'string' || value === null) return null;
        out[key.value] = value.value;
      }
      return { value: out };
    }
    default:
      return null;
  }
}

// The constant array of a body node, or null: `[]` is [], a left-nested `,` of constants is their array.
function constantArray(body) {
  if (body === null) return { value: [] };
  if (body.kind === 'Comma') {
    const left = constantArray(body.left);
    const right = constantOf(body.right);
    if (left === null || right === null) return null;
    return { value: [...left.value, right.value] };
  }
  const single = constantOf(body);
  return single === null ? null : { value: [single.value] };
}

// The compile error of a key that is a constant but not a string.
function checkConstantKey(key) {
  const found = constantOf(key);
  if (found !== null && typeof found.value !== 'string') {
    throw new JqCompileError(`Cannot use ${typeOf(found.value)} (${dumpTrunc(found.value)}) as object key`);
  }
}

// The value a shorthand key stands for: `{a}` is `{"a": .a}`.
function indexOf(key) {
  return { kind: 'Index', target: { kind: 'Identity' }, key };
}

// The keywords that start a construct jq does not take as an object value: `if`, `try`, `reduce`, `foreach`
// and `break` are prefixes here, but `{a: if ...}` does not compile in jq, where a value is a Term.
const VALUE_KEYWORDS = new Set(['if', 'try', 'reduce', 'foreach', 'break']);

// One segment of an object entry's value: a Term, never one of the constructs above.
function parseSegment(p) {
  const token = p.peek();
  if (token.type === 'keyword' && VALUE_KEYWORDS.has(token.value)) {
    p.fail(`syntax error: unexpected ${token.value}`);
  }
  return p.parsePostfix();
}

// An object entry's value: a Term, with `|` allowed between Terms: `{a: 1 | 2}` is `{"a": 2}`, while a binary
// operator needs parentheses, so `{a: 1 + 2}` does not compile.
function parseValue(p) {
  let value = parseSegment(p);
  while (p.accept('|') !== null) {
    value = { kind: 'Pipe', left: value, right: parseSegment(p) };
  }
  return value;
}

// One entry of an object: a key and its value, or a shorthand.
function parseEntry(p) {
  const token = p.peek();
  if (token.type === 'ident' || token.type === 'keyword') {
    p.next();
    const key = { kind: 'Literal', value: token.value };
    if (p.accept(':') !== null) return { key, value: parseValue(p) };
    return { key, value: indexOf(key) };
  }
  if (token.type === 'string') {
    p.next();
    const key = parseTemplate(p, token, (node) => node);
    if (p.accept(':') !== null) return { key, value: parseValue(p) };
    return { key, value: indexOf(key) };
  }
  if (token.type === 'binding') {
    p.next();
    if (!p.scope.hasVar(token.value)) throw varNotDefined(token.value);
    if (p.accept(':') !== null) return { key: { kind: 'Var', name: token.value }, value: parseValue(p) };
    return { key: { kind: 'Literal', value: token.value }, value: { kind: 'Var', name: token.value } };
  }
  if (token.type === 'punct' && token.value === '(') {
    p.next();
    const key = p.parseQuery();
    p.expect(')');
    p.expect(':');
    checkConstantKey(key);
    return { key, value: parseValue(p) };
  }
  p.fail('syntax error: an object key is a name, a string, $name or (query)');
  return null;
}

// An object: `{}` is empty; entries follow, a trailing `,` allowed.
function parseObject(p) {
  const entries = [];
  if (p.accept('}') !== null) return { kind: 'ObjectCons', entries };
  for (;;) {
    entries.push(parseEntry(p));
    if (p.accept(',') !== null) {
      if (p.accept('}') !== null) break;
      continue;
    }
    p.expect('}');
    break;
  }
  return { kind: 'ObjectCons', entries };
}

// An array: `[]` is empty, anything else a whole query whose outputs are collected.
function parseArray(p) {
  if (p.accept(']') !== null) return { kind: 'ArrayCons', body: null };
  const body = p.parseQuery();
  p.expect(']');
  return { kind: 'ArrayCons', body };
}

// `obj` with `key` set to `value`, a new object: a later key replaces an earlier one in place.
function assign(obj, key, value) {
  const next = Object.assign(newObject(), obj);
  next[key] = value;
  return next;
}

// Whether `entry` is a shorthand (`{a}`, `{"a"}`): its value indexes by the very key node it carries, so the
// key is read once and the lookup uses the key just read.
function isShorthand(entry) {
  return entry.value.kind === 'Index' && entry.value.target.kind === 'Identity' && entry.value.key === entry.key;
}

// The objects of `entries` from `index` on, each built on `obj`: the first entry outermost, a key's outputs
// outermost in its entry.
function* buildObject(entries, index, obj, input, env) {
  if (index === entries.length) {
    yield obj;
    return;
  }
  const entry = entries[index];
  for (const key of evaluate(entry.key, input, env)) {
    if (typeof key !== 'string') {
      throw new JqError(`Cannot use ${typeOf(key)} (${dumpTrunc(key)}) as object key`);
    }
    if (isShorthand(entry)) {
      yield* buildObject(entries, index + 1, assign(obj, key, indexValue(input, key)), input, env);
      continue;
    }
    for (const value of evaluate(entry.value, input, env)) {
      yield* buildObject(entries, index + 1, assign(obj, key, value), input, env);
    }
  }
}

defineSyntax('prefix', '[', (p) => parseArray(p));
defineSyntax('prefix', '{', (p) => parseObject(p));

defineNode('ArrayCons', function* arrayCons(node, input, env) {
  if (node.body === null) {
    yield [];
    return;
  }
  yield [...evaluate(node.body, input, env)];
});

defineNode('ObjectCons', function* objectCons(node, input, env) {
  yield* buildObject(node.entries, 0, newObject(), input, env);
});
