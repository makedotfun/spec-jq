// The basic filters: `.`, `|`, `,`, parentheses, number and string literals, and
// string interpolation. A Template renders its parts right to left, so the first
// interpolation varies fastest, as jq does: "\(1,2) \(3,4)" gives 1 3, 2 3, 1 4, 2 4.
import { defineNode, defineSyntax } from '../core/registry.js';
import { evaluate } from '../core/eval.js';
import { dump } from '../core/dump.js';

// renderText(value): a value as string interpolation and `tostring` write it: a
// string as it is, anything else as its jq JSON text (core/dump.js).
export function renderText(value) {
  return typeof value === 'string' ? value : dump(value);
}

// parseTemplate(p, token, wrap): the Template node of a string token; `wrap(node)`
// wraps each interpolation's node (the identity for a plain string; a format leaf
// pipes each into its Format node).
export function parseTemplate(p, token, wrap) {
  const parts = [];
  for (const part of token.value) {
    if (typeof part === 'string') parts.push(part);
    else parts.push(wrap(p.parseTokens(part)));
  }
  return { kind: 'Template', parts };
}

function parseIdentity(_p, _token) {
  return { kind: 'Identity' };
}

function parseNumber(_p, token) {
  return { kind: 'Literal', value: token.value };
}

function parseString(p, token) {
  return parseTemplate(p, token, (node) => node);
}

function parseParen(p, _token) {
  const node = p.parseQuery();
  p.expect(')');
  return node;
}

function parsePipe(p, left, token) {
  return { kind: 'Pipe', left, right: p.parseRight(token) };
}

function parseComma(p, left, token) {
  return { kind: 'Comma', left, right: p.parseRight(token) };
}

function* evalIdentity(_node, input, _env) {
  yield input;
}

function* evalLiteral(node, _input, _env) {
  yield node.value;
}

function* evalPipe(node, input, env) {
  for (const value of evaluate(node.left, input, env)) yield* evaluate(node.right, value, env);
}

function* evalComma(node, input, env) {
  yield* evaluate(node.left, input, env);
  yield* evaluate(node.right, input, env);
}

function* evalTemplate(node, input, env) {
  yield* renderParts(node.parts, node.parts.length - 1, '', input, env);
}

function* renderParts(parts, index, suffix, input, env) {
  if (index < 0) {
    yield suffix;
    return;
  }
  const part = parts[index];
  if (typeof part === 'string') {
    yield* renderParts(parts, index - 1, part + suffix, input, env);
    return;
  }
  for (const value of evaluate(part, input, env)) {
    yield* renderParts(parts, index - 1, renderText(value) + suffix, input, env);
  }
}

defineSyntax('prefix', '.', parseIdentity);
defineSyntax('prefix', 'number', parseNumber);
defineSyntax('prefix', 'string', parseString);
defineSyntax('prefix', '(', parseParen);
defineSyntax('infix', '|', parsePipe);
defineSyntax('infix', ',', parseComma);
defineNode('Identity', evalIdentity);
defineNode('Literal', evalLiteral);
defineNode('Pipe', evalPipe);
defineNode('Comma', evalComma);
defineNode('Template', evalTemplate);
