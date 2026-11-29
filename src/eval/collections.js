// L08-collections: construction, arrays `[...]` and objects `{...}` with every key form jq takes (DESIGN.md
// "Leaves"). `[E]` gathers every output of E into one array; `{...}` builds an object entry by entry, the first
// entry's outputs outermost and each key's outputs outermost within its entry, a later key replacing an earlier one
// in place. A `(query)` key that folds to a constant that is not a string does not compile; any other non-string
// key raises `Cannot use <type> (<value>) as object key` when it runs. Checked against the jq-1.8.2
// binary (the local jq 1.7 differs here: object values are Terms only there, and its `Cannot index` message
// drops the key). No value is ever changed in place.

import { JqCompileError, JqError } from '../core/errors.js';
import { evaluate } from '../core/eval.js';
import { describe } from '../core/messages.js';
import { defineNode, defineSyntax, operatorOf, syntaxOf } from '../core/registry.js';
import { BINDING_POWER } from '../core/syntax.js';
import { objectOf } from '../core/value.js';
import { parseTemplate } from './basics.js';

// --- constant folding (DESIGN.md "The parser", "Constant object keys") -------------------------------------------

const NONE = { kind: 'none' };
const IDENTITY_FOLD = { kind: 'identity' };

function valueFold(value) {
  return { kind: 'value', value };
}

/** The fold of a Template node: its text when it has no interpolation, else no fold. */
function foldTemplate(node) {
  if (!node.parts.every((part) => typeof part === 'string')) return NONE;
  return valueFold(node.parts.join(''));
}

/** The fold of a Pipe node: `.` is no code, so a pipe folds when one side is `.` and the other folds. */
function foldPipe(node) {
  const left = fold(node.left);
  const right = fold(node.right);
  if (left.kind === 'identity' && right.kind === 'value') return right;
  if (left.kind === 'value' && right.kind === 'identity') return left;
  if (left.kind === 'identity' && right.kind === 'identity') return left;
  return NONE;
}

/** The fold of a Binary node: both sides constant, and the operator not raising on them. */
function foldBinary(node) {
  const left = fold(node.left);
  const right = fold(node.right);
  if (left.kind !== 'value' || right.kind !== 'value') return NONE;
  const op = operatorOf(node.op);
  if (op === undefined) return NONE;
  try {
    return valueFold(op(left.value, right.value));
  } catch (err) {
    if (err instanceof JqError) return NONE;
    throw err;
  }
}

/** The values of an array body: a left-nested `,` chain of constants, or one constant; null when it is neither. */
function foldArrayBody(node) {
  if (node.kind === 'Comma') {
    const left = foldArrayBody(node.left);
    const right = fold(node.right);
    return left === null || right.kind !== 'value' ? null : [...left, right.value];
  }
  const one = fold(node);
  return one.kind === 'value' ? [one.value] : null;
}

/** The fold of an ArrayCons node: `[]`, or an array of constants. */
function foldArrayCons(node) {
  if (node.body === null) return valueFold([]);
  const values = foldArrayBody(node.body);
  return values === null ? NONE : valueFold(values);
}

/** The fold of an ObjectCons node: every key and value constant, every key a string. */
function foldObjectCons(node) {
  const pairs = [];
  for (const entry of node.entries) {
    const key = fold(entry.key);
    const value = fold(entry.value);
    if (key.kind !== 'value' || typeof key.value !== 'string' || value.kind !== 'value') return NONE;
    pairs.push([key.value, value.value]);
  }
  return valueFold(objectOf(pairs));
}

/**
 * fold(node): what `node` folds to at parse time: {kind: 'value', value} for a constant, {kind: 'identity'} for
 * `.` (and pipes of it), {kind: 'none'} otherwise. Only Literals, Templates without interpolation, `.`-pipes,
 * Binaries whose operator does not raise, `[]` and left-nested constant arrays, and objects of constants with
 * string keys fold; `,`, calls, `and`/`or`, `if`, `try` and the rest never do.
 */
function fold(node) {
  switch (node.kind) {
    case 'Literal':
      return valueFold(node.value);
    case 'Template':
      return foldTemplate(node);
    case 'Identity':
      return IDENTITY_FOLD;
    case 'Pipe':
      return foldPipe(node);
    case 'Binary':
      return foldBinary(node);
    case 'ArrayCons':
      return foldArrayCons(node);
    case 'ObjectCons':
      return foldObjectCons(node);
    default:
      return NONE;
  }
}

/** A `(query)` key that folds to a constant that is not a string does not compile. */
function checkConstantKey(key) {
  const folded = fold(key);
  if (folded.kind === 'value' && typeof folded.value !== 'string') {
    throw new JqCompileError('object key must be a string');
  }
}

// --- syntax ---------------------------------------------------------------------------------------------------------

/** An array constructor: `[]`, or `[` a whole query `]`. */
function parseArray(p) {
  if (p.accept(']')) return { kind: 'ArrayCons', body: null };
  const body = p.parseQuery();
  p.expect(']');
  return { kind: 'ArrayCons', body };
}

/**
 * An object value: an Expr with `|` allowed (DESIGN.md "Grammar notes"): each side read with
 * p.parseExpr(BINDING_POWER.as.bp), which stops at `,`, `as` and `}`, joined on `|`.
 */
function parseObjectValue(p) {
  let value = p.parseExpr(BINDING_POWER.as.bp);
  while (p.accept('|')) {
    value = { kind: 'Pipe', left: value, right: p.parseExpr(BINDING_POWER.as.bp) };
  }
  return value;
}

/** The `.key` a shorthand stands for: `{a}` is `{a: .a}`. */
function indexNode(key) {
  return { kind: 'Index', target: { kind: 'Identity' }, key };
}

/**
 * One object key, read after `{` or `,`; returns {key, shorthandKey, shorthandValue}: `key` the key node a `:`
 * and an explicit value follow, `shorthandKey`/`shorthandValue` the key and value when the key stands alone,
 * both null when a `:` is required. A string, identifier or keyword key is its own text; a `$name` key is the
 * variable's value with a colon, the name with the variable as its value without one; a `(query)` key is the
 * query, checked at once for a constant that is not a string. `$__loc__` and `@format` are no key form, so they
 * fail here as jq refuses them (`$__loc__` is out of scope for every wave, DESIGN.md "Out of scope").
 */
function parseObjectKey(p) {
  const token = p.peek();
  if (token.type === 'string') {
    p.next();
    const key = parseTemplate(p, token, (node) => node);
    return { key, shorthandKey: key, shorthandValue: indexNode(key) };
  }
  if (token.type === 'ident' || (token.type === 'keyword' && token.value !== '$__loc__')) {
    p.next();
    const key = { kind: 'Literal', value: token.value };
    return { key, shorthandKey: key, shorthandValue: indexNode(key) };
  }
  if (token.type === 'binding') {
    p.next();
    const variable = syntaxOf('prefix', 'binding')(p, token);
    return { key: variable, shorthandKey: { kind: 'Literal', value: token.value }, shorthandValue: variable };
  }
  if (p.accept('(')) {
    const key = p.parseQuery();
    p.expect(')');
    checkConstantKey(key);
    return { key, shorthandKey: null, shorthandValue: null };
  }
  return p.fail('expected an object key');
}

/**
 * An object constructor: `{` entries `}`, an entry a key with `:` and a value, or a key alone (its shorthand). A
 * trailing comma is allowed (`{a: 1,}`), as jq allows it; a missing comma is not.
 */
function parseObject(p) {
  const entries = [];
  let done = p.accept('}') !== null;
  while (!done) {
    const parsed = parseObjectKey(p);
    if (parsed.shorthandKey !== null && !p.at(':')) {
      entries.push({ key: parsed.shorthandKey, value: parsed.shorthandValue });
    } else {
      p.expect(':');
      entries.push({ key: parsed.key, value: parseObjectValue(p) });
    }
    if (p.accept(',')) {
      done = p.accept('}') !== null;
    } else {
      p.expect('}');
      done = true;
    }
  }
  return { kind: 'ObjectCons', entries };
}

defineSyntax('prefix', '[', parseArray);
defineSyntax('prefix', '{', parseObject);

// --- evaluation -----------------------------------------------------------------------------------------------------

defineNode('ArrayCons', function* arrayCons(node, input, env) {
  if (node.body === null) {
    yield [];
    return;
  }
  const out = [];
  for (const value of evaluate(node.body, input, env)) out.push(value);
  yield out;
});

/**
 * One entry's (key, value) pairs onto `pairs`, then the rest: the first entry's outputs are outermost, each key's
 * outputs outermost within its entry, and a non-string key raises `Cannot use <type> (<value>) as object key`.
 */
function* buildEntries(entries, index, pairs, input, env) {
  if (index === entries.length) {
    yield objectOf(pairs);
    return;
  }
  const entry = entries[index];
  for (const key of evaluate(entry.key, input, env)) {
    if (typeof key !== 'string') throw new JqError(`Cannot use ${describe(key)} as object key`);
    for (const value of evaluate(entry.value, input, env)) {
      yield* buildEntries(entries, index + 1, [...pairs, [key, value]], input, env);
    }
  }
}

defineNode('ObjectCons', (node, input, env) => buildEntries(node.entries, 0, [], input, env));
