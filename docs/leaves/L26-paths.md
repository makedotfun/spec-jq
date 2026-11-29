# L26-paths

Path expressions: `path(f)`, `getpath(p)`, `paths` and `paths(f)`, and path mode
for `.`, `|`, `,`, access, slices, iteration, calls, `as` and `def`. One file,
`src/eval/paths.js`. Path mode of `if`, `//`, `try`, `reduce`, `foreach` and
`label` is L27's, not this leaf's.

## Path mode

`path(f)` runs `f` in path mode from the pair `{path: [], value: input}` and
yields each output's path. An output whose path is `null` — a value that is no
path of the input — raises `Invalid path expression with result <value>`, so
`path(1)`, `path("x")` and `path(1+2)` all raise, and so does a value a filter
builds, like `path(.a | map(select(.b == 0)))` on `{"a":[{"b":0}]`.

Each construct's path evaluator follows the value it walks:

- `.` keeps the pair; `|` threads it through; `,` yields both sides' pairs.
- `.foo`, `.[e]` and `.[a:b]` append the key to the path — a slice appends the
  `{start, end}` object, an open end `null` — and yield the indexed value. The
  key (or the slice bounds, start outermost) runs in value mode on the input,
  before the target, as in value mode. `.a[path(.b)[0]]` on `{"a":{"b":0}}`
  is `["a","b"]`.
- `.[]` appends each index or key in turn.
- A call to a user def, or to a builtin written in jq source, runs the body in
  path mode. A builtin with a `paths` entry on its definition uses it. Any
  other builtin follows the identity rule: an output keeps the input's path
  when it is identical to the input's value, else it is no path. So
  `path(.[] | select(.>3))` on `[1,5,3]` is `[[1]]` (select yields the input
  itself), and `path(.a | .b)` is `["a","b"]`.
- `E as P | Q` runs `E` in value mode, binds each output, and runs `Q` in path
  mode on the binder's own input. `def` runs its rest in path mode with the
  definition in scope.

A non-path that reaches an index, a slice or an iteration raises jq's
message, with the key and the value it tried to step from:

- `Invalid path expression near attempt to access element <key> of <value>`;
- `Invalid path expression near attempt to iterate through <value>`.

So `path(1 | .a)` raises `... access element "a" of 1`, and
`path(.a | map(select(.b == 0)) | .[0])` raises `... access element 0 of
[{"b":0}]`. An optional `Index`, `Slice` or `Iterate` suppresses only its own
error: `1 | path(.a?)` and `1 | path(.[]?)` give no path and no error, but
`null | path(1 | .a?)` still raises the invalid-path error, because the path
is checked before the value is indexed.

## getpath

`getpath(p)` is the value at path `p` of the input, walking it with `indexValue`:
a missing key is `null`, a slice reads its range, and a step that cannot be
indexed throws jq's `Cannot index` error. A path that is no array throws `Path
must be specified as an array`. In path mode it yields the pair whose path is
the input's path followed by `p`, or no path when the input has none:
`path(getpath(["a"]))` is `["a"]`, `path(.a | getpath(["b"]))` is `["a","b"]`,
and `path(1 | getpath(["a"]))` raises `Cannot index number with string ("a")`
while `path(1 | getpath([]))` raises `Invalid path expression with result 1`.

## paths

`paths` yields every descendant's path, a child's path before the child's own
descendants: `[paths]` on `[1,[[],{"a":2}]]` is
`[[0],[1],[1,0],[1,1],[1,1,"a"]]`, and on `{}` it is `[[]]`. `paths(f)` yields
a path once for each truthy output of `f` on the value there:
`[paths(.>1)]` on `[1,2,3]` is `[[1],[2]]`, and `[paths(., .)]` on `[1,2]`
repeats each path twice.
