// L12-call: calls, `name` and `name(a; b)`, `true`, `false` and `null`, name and arity resolution at compile time,
// the builtin calling conventions (DESIGN.md "Builtins"), and the builtins `empty` and `not`. Its row is in
// DESIGN.md "Leaves". Replaces the seed stub whole.

import { JqCompileError } from '../core/errors.js';
import { Env } from '../core/env.js';
import { argCombos, evaluate } from '../core/eval.js';
import { builtinOf, defineBuiltin, defineNode, defineSyntax } from '../core/registry.js';
import { tokenize } from '../lexer/lexer.js';
import { parseProgram } from '../parser/parser.js';

/** The marker a compile-time scope binds a parameter to: never evaluated, only its presence is read. */
const PARAM = { params: [], body: null, env: null };

/**
 * paramScope(scope, params): the compile-time scope a def's body is parsed in — `scope` with each parameter of
 * `params` (`'f'` or `'$x'`, as in FuncDef) bound as a filter of arity 0, and a `$x` one as the variable `$x` too.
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

/** The compiled AST of a jq-source builtin's body, compiled once. */
const compiledBodies = new WeakMap();

function bodyAst(builtin) {
  let ast = compiledBodies.get(builtin);
  if (ast === undefined) {
    ast = parseProgram(tokenize(builtin.body), paramScope(Env.empty(), builtin.params));
    compiledBodies.set(builtin, ast);
  }
  return ast;
}

/**
 * bindDollars(dollars, index, env, input, callerEnv, next): with each `$` parameter bound once per output of its
 * argument, the first parameter outermost and the last fastest, run `next(env)`.
 */
function* bindDollars(dollars, index, env, input, callerEnv, next) {
  if (index === dollars.length) {
    yield* next(env);
    return;
  }
  const [name, arg] = dollars[index];
  for (const value of evaluate(arg, input, callerEnv)) {
    yield* bindDollars(dollars, index + 1, env.withVar(name, value), input, callerEnv, next);
  }
}

/**
 * callDefinition(def, name, args, input, callerEnv): the outputs of calling the definition `def`
 * ({params, body, env}) as `name` with the argument nodes `args`, on `input` from `callerEnv`. A filter parameter
 * is passed as a closure (its node with the caller's env); a `$` parameter is bound once per output of its argument,
 * run on the call's input in the caller's env, and bound as a filter too. The body sees the definition itself, so
 * it can recurse.
 */
function* callDefinition(def, name, args, input, callerEnv) {
  let base = def.env.withFunc(name, def.params.length, def);
  for (let i = 0; i < def.params.length; i += 1) {
    const param = def.params[i];
    const filterName = param.startsWith('$') ? param.slice(1) : param;
    base = base.withFunc(filterName, 0, { params: [], body: args[i], env: callerEnv });
  }
  const dollars = [];
  for (let i = 0; i < def.params.length; i += 1) {
    if (def.params[i].startsWith('$')) dollars.push([def.params[i].slice(1), args[i]]);
  }
  yield* bindDollars(dollars, 0, base, input, callerEnv, (bound) => evaluate(def.body, input, bound));
}

function* evaluateCall(node, input, env) {
  const def = env.getFunc(node.name, node.args.length);
  if (def !== undefined) {
    yield* callDefinition(def, node.name, node.args, input, env);
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin === undefined) throw new Error(`spec-jq: no call ${node.name}/${node.args.length}`);
  if (builtin.fn !== undefined) {
    for (const values of argCombos(node.args, input, env)) yield builtin.fn(input, ...values);
    return;
  }
  if (builtin.gen !== undefined) {
    yield* builtin.gen(input, node.args.map((arg) => ({ node: arg, env })), env);
    return;
  }
  yield* callDefinition(
    { params: builtin.params, body: bodyAst(builtin), env: Env.empty() },
    node.name,
    node.args,
    input,
    env,
  );
}

function parseCall(p, token) {
  const name = token.value;
  const args = [];
  if (p.accept('(') !== null) {
    for (;;) {
      args.push(p.parseQuery());
      if (p.accept(';') === null) break;
    }
    p.expect(')');
  }
  if (args.length === 0) {
    if (name === 'true') return { kind: 'Literal', value: true };
    if (name === 'false') return { kind: 'Literal', value: false };
    if (name === 'null') return { kind: 'Literal', value: null };
  }
  if (p.scope.getFunc(name, args.length) === undefined && builtinOf(name, args.length) === undefined) {
    throw new JqCompileError(`${name}/${args.length} is not defined`);
  }
  return { kind: 'Call', name, args };
}

defineSyntax('prefix', 'ident', parseCall);
defineNode('Call', evaluateCall);
defineBuiltin({ name: 'empty', arity: 0, gen: () => [] });
defineBuiltin({ name: 'not', arity: 0, fn: (input) => input === false || input === null });
