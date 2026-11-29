# L26-paths

Path expressions: the builtins `path(f)`, `getpath(p)`, `paths` and `paths(f)`, and path mode for `.`, `|`,
`,`, access, slices, iteration, calls, `as` and `def`. One file, `src/eval/paths.js`, plus
`test/L26-paths.test.js`. Every behaviour below was checked against the jq 1.8.2 binary.

## Path mode

In path mode each output is a pair `{path, value}`: `path` is an array of keys (numbers, strings, and
`{start, end}` objects for slices), or `null` when the output is no path of the input. `path(f)` yields
each pair's path and raises `Invalid path expression with result <value>` for a pair with no path.

- `.` yields its pair unchanged; `|` threads pairs through; `,` runs both sides on the same pair.
- An index, slice or iteration appends its key to the path. The key (or the slice bounds, the start
  outermost) is evaluated in value mode on the pair's value, before the term, as in value mode. A slice
  appends the raw `{start, end}` object, `null` for an open end (`.[1:]` gives `{"start":1,"end":null}`),
  and an index by an array or a slice object appends that key as it is.
- A non-path reaching an index, an iteration or the end of `path(f)` raises jq's messages:
  `Invalid path expression near attempt to access element <key> of <value>`,
  `Invalid path expression near attempt to iterate through <value>`,
  `Invalid path expression with result <value>` (each `<...>` is `dumpTrunc`'s text).
- An `optional` step drops only its own error (`Cannot index ...`, `Cannot iterate over ...`, the slice
  error); the Invalid-path-expression errors are not its own and still raise, so `null | path(1 | .a?)`
  raises, while `1 | path(.a?)` gives nothing.

## Calls

A call in path mode runs a user def's body in path mode (a filter parameter's closure likewise, so
`path(def f(g): g; f(.a))` is `["a"]`); a builtin with a `paths` entry runs that; a jq-source builtin runs
its body in path mode; any other builtin follows the identity rule on its value-mode outputs. That is
what makes `path(.[] | select(.>3))` give `[[1]]` and `path(.a | map(...))` a non-path (a fresh array).

The identity rule for a builtin needs jq's notion of identical, which is the same value, not merely an
equal one: a freshly computed number or string never keeps a path (`path(.a | length)` on `{"a":1}` is
`Invalid path expression with result 1`, although `length` returns 1), while `null` and the booleans are
singletons and a container handed back itself keeps it. The one exception is a builtin that yields its
input itself: jq defines `select` and the type selectors through `select`, so their outputs are the
input's own values and keep its path, numbers and strings included. `keepsPath` in `paths.js` is that
rule; `length`, `type`, `keys`, `sort` and the rest never keep a path on a number or string.

## `as` and `def`

- `as` runs its source in value mode — an error of the source is its value-mode error, so
  `path((1 | .a) as $x | .)` raises `Cannot index number with string ("a")` — and its body in path mode
  on the pair the binder received. So `.a as $x | .b` gives `["b"]`, `.a as $x | .` gives `[]`, and
  `.a as $x | $x` is no path (the variable's value is not the pair's value).
- A `$` parameter is bound the same way, from its argument evaluated in value mode, so
  `path(def f($x): $x; f(.a))` is no path either.
- A `FuncDef` binds the def and runs its rest in path mode.

## The builtins

- `getpath(p)` reads one path with `getPath` (each key read by `indexValue` in turn); a non-array `p`
  raises `Path must be specified as an array`, and an unreadable key raises `indexValue`'s own error
  (`Cannot index object with number (1)`, `Array/string slice indices must be integers`). In path mode
  `getpath(p)` yields the pair whose path is the incoming path followed by `p` — `path(.a |
  getpath(["b"]))` is `["a","b"]` — or no path when the incoming path is none.
- `paths` enumerates every path below the root, depth-first, the path of each child before its own
  children: `[paths]` on `[1, [[], {"a": 2}]]` is `[[0], [1], [1, 0], [1, 1], [1, 1, "a"]]`.
- `paths(f)` yields a path once for each truthy output of `f` run in value mode on the value at that
  path, the root included (its path is never yielded, but `f` still runs on it, so `paths(.+1)` on
  `{"a":1}` raises the root's addition error before anything is yielded). So `[paths(select(.>0))]` on
  `{"a":1,"b":-1}` is `[["a"]]`, `[paths(1,2)]` on `{"a":1,"b":2}` repeats each path twice, and
  `[paths(empty)]` is `[]`.
- `pathsOf(node, value, env)` is the path arrays `path(node)` yields, raising for a result that is no
  path; `getPath(value, path)` is the shared export for later leaves.

## What this leaf does not do

- Path mode of `if`, `//`, `try`, `reduce`, `foreach` and `label` is L27-paths-control's, not this
  leaf's. In this tree those kinds still raise L27's not-implemented error in path mode.
- Destructuring patterns beyond a plain `$name` are L24/L25's, which have not landed, so `as` in path
  mode here only ever binds a `$name`.
- A freshly computed number or string that happens to equal the pair's value keeps its path through
  core's identity rule for node kinds with no path evaluator of their own (`Literal`, `Binary`,
  `Template`, `Var`): `path(.a | 1)` on `{"a":1}` gives `[["a"]]` here, while jq 1.8.2 raises
  `Invalid path expression with result 1`. That rule lives in `src/core/eval.js` (`identical` compares
  numbers by value), outside this leaf's owned files, so this leaf cannot fix it; the differential
  harness in `/tmp/diff-L26.mjs` records the cases it affects.
