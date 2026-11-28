// L12-call: calls, `name` and `name(a; b)`, `true`, `false` and `null`, name and arity resolution at compile time,
// the builtin calling conventions (DESIGN.md "Builtins"), and the builtins `empty` and `not`. Its row is in
// DESIGN.md "Leaves".
//
// A call names a `def` in the compile-time scope, which sees itself and the defs before it, or a registered
// builtin of that arity; anything else is a compile error, raised before any output. `true`, `false` and `null`
// are identifiers this leaf reads as literals. A user-defined call runs in the definition's own environment: a
// `$x` parameter binds `$x` once for each output of its argument, run on the call's input in the caller's
// environment, and binds `x` as a filter too; a filter parameter is passed as a closure over the caller's
// environment. The first `$` argument is outermost and the last fastest. A builtin is one of three forms: `fn`,
// called once for each `argCombos` tuple of its argument values; `gen`, called once with its arguments as
// closures; or `params` and `body`, jq source compiled once with only the builtins in scope.

import { Env } from '../core/env.js';
import { argCombos, evaluate } from '../core/eval.js';
import { tokenize } from '../lexer/lexer.js';
import { parseProgram } from '../parser/parser.js';
import { builtinOf, defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { truthy } from '../core/value.js';

// The compile-time marker a parameter is bound to: the parser only ever asks whether the name is bound.
const PARAM = true;

// A jq-source builtin's body, compiled once, keyed by its definition.
const compiledBodies = new Map();

/**
 * paramScope(scope, params): the compile-time scope a def's body is parsed in, `scope` with each parameter of
 * `params` (`'f'` or `'$x'`, as in `FuncDef`) bound as a filter of arity 0, and a `$x` one as the variable `$x`
 * too (DESIGN.md "Layers and imports", "Shared exports").
 */
export function paramScope(scope, params) {
  let out = scope;
  for (const param of params) {
    if (param.startsWith('$')) {
      const name = param.slice(1);
      out = out.withVar(name, PARAM).withFunc(name, 0, PARAM);
    } else {
      out = out.withFunc(param, 0, PARAM);
    }
  }
  return out;
}

// A jq-source builtin's body, compiled with only the builtins in scope.
function bodyOf(builtin) {
  let compiled = compiledBodies.get(builtin);
  if (compiled === undefined) {
    compiled = parseProgram(tokenize(builtin.body), paramScope(Env.empty(), builtin.params));
    compiledBodies.set(builtin, compiled);
  }
  return compiled;
}

// Runs `definition` on `input`: binds its parameters from `params[index]` on, then runs its body. A `$x`
// parameter binds `$x` once for each output of its argument, the first `$` argument outermost, and binds `x`
// as a filter too; a filter parameter is a closure over the caller's environment.
function* callDefinition(definition, args, input, callerEnv) {
  const params = definition.params;
  function* bind(index, env) {
    if (index === params.length) {
      yield* evaluate(definition.body, input, env);
      return;
    }
    const param = params[index];
    if (param.startsWith('$')) {
      const name = param.slice(1);
      for (const value of evaluate(args[index], input, callerEnv)) {
        const valueFn = { params: [], body: { kind: 'Literal', value }, env: Env.empty() };
        yield* bind(index + 1, env.withVar(name, value).withFunc(name, 0, valueFn));
      }
      return;
    }
    yield* bind(index + 1, env.withFunc(param, 0, { params: [], body: args[index], env: callerEnv }));
  }
  yield* bind(0, definition.env);
}

function* evaluateCall(node, input, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* callDefinition(definition, node.args, input, env);
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new Error(`spec-jq: no definition for ${node.name}/${node.args.length}`);
  if (builtin.fn !== undefined) {
    for (const values of argCombos(node.args, input, env)) yield builtin.fn(input, ...values);
    return;
  }
  if (builtin.gen !== undefined) {
    yield* builtin.gen(input, node.args.map((arg) => ({ node: arg, env })), env);
    return;
  }
  const source = { params: builtin.params, body: bodyOf(builtin), env: Env.empty() };
  yield* callDefinition(source, node.args, input, env);
}

// The prefix parse function of an identifier: `true`, `false` and `null` are literals; anything else is a call
// `name` or `name(a; b)`, whose arguments are whole queries separated by `;`. The name must resolve at compile
// time to a `def` in scope or a registered builtin of that arity.
function parseCall(p, token) {
  const name = token.value;
  if (name === 'true') return { kind: 'Literal', value: true };
  if (name === 'false') return { kind: 'Literal', value: false };
  if (name === 'null') return { kind: 'Literal', value: null };
  const args = [];
  if (p.accept('(') !== null) {
    args.push(p.parseQuery());
    while (p.accept(';') !== null) args.push(p.parseQuery());
    p.expect(')');
  }
  if (p.scope.getFunc(name, args.length) === undefined && builtinOf(name, args.length) === undefined) {
    p.fail(`${name}/${args.length} is not defined`);
  }
  return { kind: 'Call', name, args };
}

defineSyntax('prefix', 'ident', parseCall);
defineNode('Call', evaluateCall);
defineBuiltin({ name: 'empty', arity: 0, gen: () => [] });
defineBuiltin({ name: 'not', arity: 0, fn: (input) => !truthy(input) });
