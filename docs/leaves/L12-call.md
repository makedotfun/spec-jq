# L12-call — calls, `true`/`false`/`null`, arity resolution, `empty` and `not`

## What was built

- `src/eval/call.js` (whole file, replaces the seed stub): the prefix `ident`
  syntax, the `Call` node (`name`, `args`), the shared `paramScope` export,
  and the builtins `empty/0` and `not/0`.
- `test/L12-call.test.js`: the public examples that only need landed leaves,
  the truth table of `not`, the behaviour of `empty`, the compile errors for
  unknown names and wrong arities, and unit checks for `paramScope`.
- This file: notes only.

## Semantics

- `true`, `false` and `null` with no arguments are literals, not calls. With
  arguments they are calls, and fail the arity check like any other name.
- A call `name` or `name(a; b)` parses each argument as a whole query
  (arguments are separated by `;`; `,` and `|` stay inside an argument).
  Empty parentheses are a syntax error, as in jq.
- Name and arity are resolved at compile time: the name must be a def in the
  current scope or a registered builtin of that arity, or the program does
  not compile at all — before any output. The error is a `JqCompileError`
  whose message reads `<name>/<arity> is not defined`.
- A call first looks for a user def in the runtime environment, then for a
  builtin. A def's filter parameters are passed as closures (argument node
  with the caller's env); a `$` parameter is bound once per output of its
  argument, run on the call's input in the caller's env, and bound as a
  filter too. The first `$` argument is outermost and the last fastest. The
  body sees the def itself, so it can recurse.
- Builtins come in three forms: `fn` (one value per combination of argument
  outputs, first argument varying fastest), `gen` (once, each argument a
  closure to evaluate as needed), and `params` + `body` (jq source, compiled
  once with only the builtins in scope, under `paramScope`).
- `empty/0` yields nothing; `not/0` is the negation of jq truthiness
  (everything except `false` and `null` is true).
- `paramScope(scope, params)` is the compile-time scope a def's body is
  parsed in: each parameter bound as a filter of arity 0, and a `$x`
  parameter also as the variable `$x`.

## What is NOT verified here

- Calls of user defs (including recursion and `$` parameter order) cannot be
  exercised end to end yet: `def` itself is L16, still a stub, so no def can
  be parsed in this tree. The dispatch code follows DESIGN.md "Evaluation"
  and "Builtins" word for word; it becomes testable once L16 lands.
- The `params` + `body` builtin form likewise has no registered user in wave
  1, so its compile-once path is implemented but not exercised by a case.

## How to check

From the repository root, with Node 22 or later:

```sh
node tools/run.mjs --cases examples --out /tmp/spec-jq-result.json
```

then compare every case's record against the canonical expectation with the
script in the README ("Checking on your own machine"). The leaf's own
public cases are `L12-call.ex1`, `ex2`, `ex3`, `ex7` and `ex8` in
`examples/L12-call.json` (ex4/ex5 need L09, ex6/ex9 need L08/L07).

Lint the files the leaf sends:

```sh
(cd tools/gate && npm ci)
tools/gate/node_modules/.bin/eslint -c tools/gate/eslint.config.mjs --max-warnings 0 src/eval/call.js test/L12-call.test.js
```

Run the leaf's tests:

```sh
node --test test/L12-call.test.js
```
