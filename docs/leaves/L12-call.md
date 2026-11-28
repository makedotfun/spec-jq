# L12-call

Calls: `name` and `name(a; b)`, the literals `true`, `false` and `null`, name and arity
resolution at compile time, the builtin calling conventions, and the builtins `empty` and
`not`. Weight 3, layer `eval`, parent L04-basics. It opens L13-logic, L14-if, L18-type-length,
L19-keys-has and L20-map-select.

## Parsing

The prefix parse function of an `ident` token (`src/eval/call.js`, `parseCall`):

- `true`, `false` and `null` are read as `Literal` nodes, as DESIGN.md's grammar notes say.
- Anything else is a `Call` node `{kind: 'Call', name, args}`. Arguments follow in
  parentheses, as whole queries separated by `;` (`f(1, 2; 3)` has two arguments, `1, 2`
  and `3`); empty parentheses are a syntax error, as in jq.
- The name must resolve at compile time: a `def` of that name and arity in the
  compile-time scope (which sees itself and the defs before it), or a registered builtin
  of that arity. Anything else is a `JqCompileError`, raised before any output, e.g.
  `foo/0 is not defined`, `not/1 is not defined`. A user-defined function shadows a
  builtin of the same name and arity.

## Evaluation

`evaluateCall` resolves the call at run time the same way: a user-defined function first,
then a builtin. A builtin is one of the three forms of DESIGN.md "Builtins":

- `fn(input, ...args)`, called once for each `argCombos` tuple of its argument values
  (the first argument varying fastest, jq's order for its C-coded builtins);
- `gen(input, args, env)`, called once, each argument a closure `{node, env}` to evaluate
  as the builtin needs;
- `params` and `body`, jq source compiled once by this leaf (through the lexer and
  parser directly, so the layer order holds) with only the builtins in scope, then run
  as a user-defined function.

A user-defined call (`callDefinition`) runs in the definition's own environment. A `$x`
parameter binds `$x` once for each output of its argument, run on the call's input in
the caller's environment, and binds `x` as a filter too; a filter parameter is passed
as a closure over the caller's environment. The first `$` argument is outermost and the
last fastest, so `def f($a; $b): [$a, $b]` with `f(1, 2; 10, 20)` gives
`[1, 10], [1, 20], [2, 10], [2, 20]`.

`paramScope(scope, params)` is the shared export L16-def and this leaf's jq-source
builtins use: the compile-time scope a def's body is parsed in, `scope` with each
parameter bound as a filter of arity 0, and a `$x` one as the variable `$x` too.

## Builtins

- `empty/0`: a `gen` builtin that yields no outputs.
- `not/0`: an `fn` builtin, `!truthy(input)` — only `false` and `null` are false in jq.

Path mode is not this leaf's: L26-paths registers the `Call` path evaluator, so this
file registers none and the identity rule applies until then.

## Checking

```sh
node --test test/L12-call.test.js
node tools/run.mjs --cases examples --out /tmp/spec-jq-result.json
```

The L12 examples that only need L04-basics and L12-call (ex1–ex3, ex7–ex8) must match
jq 1.8.2; the others need leaves that have not landed yet.
