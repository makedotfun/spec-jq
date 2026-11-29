# L27-paths-control

Path mode through `if`, `//`, `try` and `?`, `reduce`, `foreach`, `label` and `break`. A path-mode output is
`{path, value}`: `path` an array of keys, or `null` when the output is no path of the input.

## Nodes

- `If`, `Alternative`, `Try`, `Reduce`, `Foreach`, `Label` — path-mode evaluators in `src/eval/paths-control.js`;
  `Var` is also registered there, because a `$name` bound from a path-mode source carries its path.
- `src/core/env.js` gains the `varpath` namespace: `withVarPath(name, path)` and `getVarPath(name)`. A nearer
  `var` for the same name shadows the path, so a plain rebind binds no path.

## Semantics (jq 1.8.2)

- `if`: the condition runs in value mode on the pair's value; each branch runs in path mode on the pair. With
  no `else`, a false condition yields the pair itself. A condition error propagates.
- `//`: the left runs in path mode; each output whose value is neither `false` nor `null` is yielded. When none
  qualifies, the right runs in path mode on the pair. An error of the left propagates after the outputs it already
  yielded; the right never runs on a left error.
- `try`: the body runs in path mode, lazily, so outputs before an error are yielded first. On a `JqError` the
  handler, if any, runs in path mode on `{path: null, value: err.value}`; with no handler the error is swallowed.
  A `break` is no `JqError`, so it travels through `try` to its `label` (DESIGN.md "Errors": no hidden case holds
  a break inside a `try`).
- `reduce`: INIT and UPDATE run in path mode on a pair with no path — the accumulator is a computed value, not a
  path of the input, so an index step on it raises the invalid-path error. SOURCE runs in value mode and never
  moves the path state. Per INIT output, the first SOURCE runs on the input and later ones on `null` (as in value
  mode). Each UPDATE output becomes the accumulator (the last wins); an UPDATE with no output leaves the
  accumulator `{null, null}`. The `reduce` yields one pair per INIT output: the final accumulator pair, taking the
  path state back when its value is the state's value.
- `foreach`: INIT runs in path mode on a pair with no path; SOURCE runs in path mode on the pair, so its items
  carry paths; UPDATE runs in path mode on the accumulator pair. A `$x` bound from SOURCE carries the item's path
  wherever it is read in path mode. The two-part form emits each UPDATE output pair raw; the three-part form runs
  EXTRACT in path mode on each new accumulator pair and emits its outputs raw. Neither form takes any path back.
  An UPDATE with no output leaves the accumulator `{null, null}` and emits nothing. Each INIT output is a starting
  state, and SOURCE runs on the input for every one.
- `label`: evaluates its body in path mode under a fresh label id and swallows a `break` for that id only.
- A `$name` bound by `as`, a `def` parameter, or a `reduce` source carries no path and follows the identity rule
  where it is read in path mode.

## Known divergences (inherited from the design, not fixed here)

- Numbers are identical by value in the identity rule, so a literal or computed number equal to the input keeps
  its path where jq 1.8.2 treats it as no path (DESIGN.md "Out of scope"; e.g. `path(try (1 | .a) catch .)`).
- A `def` parameter does not carry its argument's path, because `Call` evaluates arguments in value mode (L26);
  fixing that would touch `paths.js` / `call.js`, outside this leaf's files.

## Exports

`withVarPath` / `getVarPath` on `Env`. The path-mode evaluators for `If`, `Alternative`, `Try`, `Reduce`,
`Foreach`, `Label` and `Var`.
