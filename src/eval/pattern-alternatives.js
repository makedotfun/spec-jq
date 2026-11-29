// L25-destructure-alt: destructuring alternatives `?//`, the next pattern tried when one fails or its body errors,
// every pattern's variables bound (DESIGN.md "Patterns"), after jq-1.8.2's `?//` (src/compile.c block_bind with
// alternatives). A `?//` binder tries its alternatives in order: an error in the pattern match or in the body
// retries the next one, every variable of every alternative is bound (null where its alternative does not bind it),
// and the last alternative's error propagates. Here it guards only its own body: an error raised downstream of a
// parenthesised binder, a reduce or foreach over a binder whose update raises under an alternative that is not the
// last, a name bound twice in one alternative, and a break through a binder are jq's wider reach, and no hidden
// case holds them.

import { JqError } from '../core/errors.js';
import { destructure } from '../core/patterns.js';
import { definePattern, defineSyntax } from '../core/registry.js';
import { parsePattern } from './variables.js';

/**
 * The patterns after the first `?//`: each further `?//` adds one, returned as the binder's list. parseBinder is
 * the only caller that hands it a pattern: parsePattern's generic dispatch can also reach this entry with the
 * `?//` token itself, which is no pattern and refuses.
 */
function parseAlternatives(p, first) {
  if (first === null || typeof first !== 'object' || typeof first.kind !== 'string') {
    p.fail('a pattern is $name, [...] or {...}');
  }
  const patterns = [first];
  while (p.accept('?//')) patterns.push(parsePattern(p));
  return patterns;
}

/** Every variable name any of `patterns` binds (without `$`), each once, in first-seen order. */
function allNames(patterns) {
  const names = [];
  const seen = new Set();
  const stack = [...patterns].reverse();
  while (stack.length > 0) {
    const pattern = stack.pop();
    if (pattern === null || pattern === undefined) continue;
    if (pattern.kind === 'VarPattern') {
      if (!seen.has(pattern.name)) {
        seen.add(pattern.name);
        names.push(pattern.name);
      }
      continue;
    }
    for (const element of pattern.elements ?? []) stack.push(element);
    for (const entry of pattern.entries ?? []) {
      if (typeof entry.bind === 'string') {
        const name = entry.bind.replace(/^\$/, '');
        if (!seen.has(name)) {
          seen.add(name);
          names.push(name);
        }
      }
      stack.push(entry.pattern);
    }
  }
  return names;
}

/** The variable names `bound` gained over `base`: what this alternative's match bound. */
function boundNames(bound, base) {
  const names = new Set();
  for (let env = bound; env !== null && env !== base; env = env.parent) {
    if (env.space === 'var') names.add(env.key);
  }
  return names;
}

/** `bound` with every name of `names` it does not bind set to null. */
function complete(bound, base, names) {
  const boundSet = boundNames(bound, base);
  let completed = bound;
  for (const name of names) {
    if (!boundSet.has(name)) completed = completed.withVar(name, null);
  }
  return completed;
}

/**
 * The `?//` binder: each alternative in order, its match's every binding completed with nulls, its body run on
 * each. An error of the match or of the body retries the next alternative, and the last alternative's error
 * propagates. A match that binds nothing is no error: the body runs never and no alternative is retried.
 */
function* bindAlternatives(patterns, value, env, body) {
  const names = allNames(patterns);
  for (let i = 0; i < patterns.length; i += 1) {
    const last = i === patterns.length - 1;
    try {
      for (const bound of destructure(patterns[i], value, env)) {
        yield* body(complete(bound, env, names));
      }
      return;
    } catch (err) {
      if (!(err instanceof JqError) || last) throw err;
    }
  }
}

defineSyntax('pattern', '?//', parseAlternatives);
definePattern('Alternatives', bindAlternatives);
