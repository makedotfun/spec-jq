# L26-paths — path(f), getpath, paths; path mode of the basics, access, calls, `as`, def

Parents: L06-access, L07-iterate, L16-def, L08-collections.

## Path evaluators

`src/eval/paths.js` registers the path-mode evaluators (`definePaths`) of `Identity`,
`Pipe`, `Comma`, `Index`, `Slice`, `Iterate`, `Call`, `FuncDef` and `Bind`. In path
mode each output is a pair `{path, value}`: `path` an array of keys (numbers,
strings, and `{start, end}` objects for slices), or `null` when the output is no
path of the input. A key, a slice bound or a filter argument is evaluated in value
mode on the pair's value; the target of an access, and the body of a pipe, a comma,
a call or a def, run in path mode.

- `.` yields its pair unchanged; `|` threads the pairs through; `,` concatenates
  them.
- `Index` and `Slice` append the evaluated key (or the `{start, end}` object) to
  the target's path. A target pair that is no path raises `Invalid path expression
  near attempt to access element <key> of <value>`, even under `?`; a step that
  raises its own error (`Cannot index ...`) is dropped by `?` instead.
- `Iterate` appends each entry's key. A target pair that is no path raises
  `Invalid path expression near attempt to iterate through <value>`, even under
  `?`; a value that cannot be iterated is dropped by `?` instead.
- `Call` of a user def (or a filter parameter) runs the def's body in path mode
  on the call's pair, its `$` arguments evaluated in value mode on the pair's
  value; a builtin with a `paths` generator runs it; a jq-source builtin runs its
  body in path mode; any other builtin runs in value mode and keeps the path only
  when its output is identical to the pair's value (the identity rule).
- `FuncDef` runs its `rest` in path mode with the def bound.
- `Bind` (`E as P | Q`) evaluates its source in value mode on the pair's value,
  binds the patterns to each output, and runs its body in path mode on the
  binder's own pair — so `path(.a as $x | .b)` is `["b"]`, while
  `path(.a | . as $x | .b)` is `["a","b"]`. A `$x` read is a non-path: variables
  carry values, not paths.

A node kind with no registered path evaluator follows the identity rule
(`src/core/eval.js`): each output keeps the input's path when it is identical to
the input's value, else it is no path. A non-path that reaches the end of
`path(f)` raises `Invalid path expression with result <value>`, after the paths
before it have been yielded. Each `<...>` is `dumpTrunc`'s text.

## Builtins

- `path/1` (`gen`): the paths `pathsOf` yields for its argument on the input.
- `getpath/1` (`fn` with a `paths` generator): `getpath(p)` is `getPath` of the
  input by `p`; a `p` that is not an array raises `Path must be specified as an
  array`. In path mode it yields `{path: p, value: getpath(p)}` for each `p` its
  argument yields, whatever the input pair's path is.
- `paths/0` (`gen`): every path of the input but its own, in depth-first order —
  a path, then its children, in order (`{"a":[1,2]}` gives `["a"]`, `["a",0]`,
  `["a",1]`).
- `paths/1` (`gen`): the paths of `paths/0` whose value passes `f`, the path
  yielded once for each truthy output of `f` on that value.

## Shared exports

- `getPath(value, path)`: jq's getpath of one path array on one value, through
  `indexValue` (L06): a missing key reads `null`, a slice key reads the slice.
- `pathsOf(node, value, env)`: the path arrays `path(node)` yields on `value` in
  `env`, lazily — a path yielded before a non-path is out before the error, which
  is `Invalid path expression with result ...`.

## Note

This design's `identical` compares strings by content and numbers by their
double, where jq-1.8.2 compares them by reference (DESIGN.md, "Where a
JavaScript clone parts from jq-1.8.2"): `path(.a | 1)` gives `["a"]` here and
raises in jq-1.8.2, and the cases never look.
