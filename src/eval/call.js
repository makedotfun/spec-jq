// L12-call: calls, `name` and `name(a; b)`, `true`, `false` and `null`, name and arity resolution at compile time,
// the builtin calling conventions (DESIGN.md "Builtins"), and the builtins `empty` and `not`. Its row is in
// DESIGN.md "Leaves".

import { Env } from '../core/env.js';
import { JqCompileError } from '../core/errors.js';
import { argCombos, evaluate } from '../core/eval.js';
import { builtinOf, defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { tokenize } from '../lexer/lexer.js';
import { parseProgram } from '../parser/parser.js';

// The identifiers jq reads as literals (DESIGN.md "The parser"). A literal's name used with arguments is a call
// like any other: `true(1)` names true/1, which is not defined, and does not compile.
const LITERALS = new Map([
  ['true', true],
  ['false', false],
  ['null', null],
]);

// What a parameter stands for in a compile-time scope (core/env.js: the values there are only markers). It is
// shaped like a definition, of a filter with no parameters, so a scope reader sees the binding's kind.
const PARAM = Object.freeze({ params: [], body: null, env: null });

/**
 * paramScope(scope, params): the compile-time scope a def's body is parsed in (DESIGN.md "Layers and imports"):
 * `scope` with each parameter of `params` ('f', or '$x' with its $) bound as a filter of arity 0, and a '$x' one
 * as the variable $x too. L16-def parses each def body under it; below, a jq-source builtin's body is compiled
 * under it.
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

// A call must name a def in scope, which sees itself and the defs before it, or a registered builtin of that
// arity (DESIGN.md "The parser"). Anything else is a compile error, raised while parsing, before any output.
function resolve(p, name, arity) {
  if (p.scope.getFunc(name, arity) !== undefined) return;
  if (builtinOf(name, arity) !== undefined) return;
  throw new JqCompileError(`${name}/${arity} is not defined`);
}

function parseCall(p, token) {
  const name = token.value;
  const args = [];
  if (p.accept('(') !== null) {
    if (p.at(')')) p.fail('a call names at least one argument inside its ( )');
    args.push(p.parseQuery());
    while (p.accept(';') !== null) args.push(p.parseQuery());
    p.expect(')');
  }
  if (args.length === 0 && LITERALS.has(name)) return { kind: 'Literal', value: LITERALS.get(name) };
  resolve(p, name, args.length);
  return { kind: 'Call', name, args };
}

// The outputs of a call of `definition` ({params, body, env}) on `input`, its argument nodes `args` read in the
// caller's `env`: the definition's body run on the call's input, in the definition's own env extended by the
// parameter bindings bind() makes.
function* invoke(definition, args, input, env) {
  yield* bind(definition, args, 0, input, env, definition.env);
}

// Binds parameter `index` of `definition` into `bodyEnv`, then the rest. A filter parameter is bound as the
// closure of its argument node in the caller's env. A $ parameter runs its argument on the call's input in the
// caller's env and binds once for each output, the first $ argument outermost and the last fastest (DESIGN.md
// "Evaluation"); it binds the name as a filter over the variable too, as `def f($x): ...` reads as `def f(x):
// x as $x | ...` with `x` itself still callable.
function* bind(definition, args, index, input, env, bodyEnv) {
  if (index === definition.params.length) {
    yield* evaluate(definition.body, input, bodyEnv);
    return;
  }
  const param = definition.params[index];
  if (param.startsWith('$')) {
    const name = param.slice(1);
    for (const value of evaluate(args[index], input, env)) {
      const bound = bodyEnv.withVar(name, value);
      const asFilter = { params: [], body: { kind: 'Var', name }, env: bound };
      yield* bind(definition, args, index + 1, input, env, bound.withFunc(name, 0, asFilter));
    }
    return;
  }
  const closure = { params: [], body: args[index], env };
  yield* bind(definition, args, index + 1, input, env, bodyEnv.withFunc(param, 0, closure));
}

// A jq-source builtin's definition: its body compiled once, with only the builtins in scope, under paramScope
// (DESIGN.md "Builtins"), keyed by the registered definition itself.
const compiled = new WeakMap();

function builtinDefinition(builtin) {
  let definition = compiled.get(builtin);
  if (definition === undefined) {
    const body = parseProgram(tokenize(builtin.body), paramScope(Env.empty(), builtin.params));
    definition = { params: builtin.params, body, env: Env.empty() };
    compiled.set(builtin, definition);
  }
  return definition;
}

// A def in the run's env shadows a builtin of the same name and arity, as at compile time. A builtin is called
// by its registered form (DESIGN.md "Builtins"): an `fn` once for each argCombos tuple of its arguments'
// outputs, the first argument varying fastest; a `gen` once, its arguments as closures; a jq-source body as a
// def of it.
function* evaluateCall(node, input, env) {
  const definition = env.getFunc(node.name, node.args.length);
  if (definition !== undefined) {
    yield* invoke(definition, node.args, input, env);
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new Error(`spec-jq: no def or builtin ${node.name}/${node.args.length}`);
  if (builtin.fn !== undefined) {
    for (const tuple of argCombos(node.args, input, env)) yield builtin.fn(input, ...tuple);
    return;
  }
  if (builtin.gen !== undefined) {
    yield* builtin.gen(input, node.args.map((arg) => ({ node: arg, env })), env);
    return;
  }
  yield* invoke(builtinDefinition(builtin), node.args, input, env);
}

defineSyntax('prefix', 'ident', parseCall);
defineNode('Call', evaluateCall);
defineBuiltin({ name: 'empty', arity: 0, gen: () => [] });
defineBuiltin({ name: 'not', arity: 0, fn: (input) => input === false || input === null });
