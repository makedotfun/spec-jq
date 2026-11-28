# L12-call

Calls, the literal identifiers, and the builtin calling conventions, in `src/eval/call.js`.

## What it registers

- `prefix ident`: an identifier is a term. `true`, `false` and `null` read as `Literal` nodes; anything else
  reads as a `Call` node, with the argument list in `( )` — arguments are whole queries separated by `;`, and
  `f()` with none is a syntax error, as in jq.
- node `Call`: the evaluator below.
- builtins `empty/0` (a `gen` that yields nothing) and `not/0` (an `fn`: only `false` and `null` are falsy).

## Resolution

Names are resolved while parsing, before any output: a call must name a def in the parser's scope (which sees
itself and the defs before it) or a registered builtin of that arity, else a `JqCompileError`. A literal's name
used with arguments is a call like any other, so `true(1)` names the undefined `true/1` and does not compile. At
run time a def in the environment shadows a builtin of the same name and arity, as at compile time.

## Calling

- A def (`{params, body, env}`) runs its body on the call's input in its own env, extended by its parameters. A
  filter parameter binds as a closure: no parameters, the argument node as its body, the caller's env. A `$x`
  parameter runs its argument on the call's input in the caller's env and binds once per output — the first `$`
  argument outermost, the last fastest — and binds `x` as a filter over the variable too.
- An `fn` builtin is called once for each `argCombos` tuple of its arguments' outputs, the first argument
  varying fastest.
- A `gen` builtin is called once, its arguments as closures `{node, env}`.
- A jq-source builtin (`params` + `body`) is compiled once — its body parsed under `paramScope` with only the
  builtins in scope, the compiled definition cached by the registered definition — and called as a def of it.

## Exports

- `paramScope(scope, params)`: the compile-time scope a def's body is parsed in — `scope` with each parameter
  bound as a filter of arity 0, and a `$x` parameter as the variable `$x` too. L16-def parses def bodies under
  it, and the jq-source builtin compilation above uses it.

## Tests

`test/L12-call.test.js` (`node --test`): the literals on every input type, `not`'s falsiness, `empty`'s
downstream silence, compile-time resolution (unknown names, wrong arities, `f()`, `true(1)`), dispatch to
unlanded leaves' stubs, and the three builtin forms exercised through test-only `spec_*` builtins registered in
the test process alone.
