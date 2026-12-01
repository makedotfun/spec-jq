# L26-paths

Path expressions: the builtins `path(f)`, `getpath(p)`, `paths` and `paths(f)`, and path mode for
`.`, `|`, `,`, access, slices, iteration, calls, `as` and `def`. One file, `src/eval/paths.js`.

## Path mode

`path(f)`, `paths`, `del`, `to_entries`, `|=` and the other assignments evaluate `f` in path mode. In
path mode each output is a pair `{path, value}`: `path` is an array of keys (numbers, strings, and
`{start, end}` objects for slices), or `null` when the output is no path of the input. A step that
stays on the input's path extends it; anything else becomes a non-path.

- `.` keeps the path; `a | b` runs `b` in path mode on each pair `a` yields; `a, b` yields `a`'s
  pairs, then `b`'s. So `path(.a | .b)` is `["a", "b"]` and `path(.a, .b)` is `["a"]`, `["b"]`.
- An index extends the path by its key, a slice by its `{start, end}` object, an iteration by each
  element's key: `path(.a[1:3])` is `["a", {"start": 1, "end": 3}]`, `path(.a[0, 1])` is
  `["a", 0]`, `["a", 1]`. The key (or the bounds, start outermost) runs in value mode on the
  input before the term, as in value mode, so `path(.a[.k])` reads `.k` from the input. A path is
  yielded even where the value is absent: `path(.a[0])` on `{}` is `["a", 0]`.
- Anything without a path evaluator of its own follows the identity rule: it runs in value mode,
  and each output keeps the input's path when it is the input's value, else it is no path. So
  `path(.a | select(.b))` is `["a"]` (select passes the value on unchanged), while
  `path(.a | map(...))` and `path(.a | length)` are no path (a new array, a new number).

## The errors

A non-path that reaches an index, an iteration or the end of `path(f)` raises jq's message, with
each value quoted as `dumpTrunc` writes it:

- `Invalid path expression with result <value>` — at the end of `path(f)`, as
  `path(.a | map(select(.b == 0)))` on `{"a": [{"b": 0}]` raises with result `[{"b": 0}]`;
- `Invalid path expression near attempt to access element <key> of <value>` — at an index, as
  `path(.a | map(...) | .[0])` raises about element `0` of `[{"b": 0}]`;
- `Invalid path expression near attempt to iterate through <value>` — at an iteration, as
  `path(.a | map(...) | .[])` raises about `[{"b": 0}]`.

An `optional` step drops only its own error: `1 | path(.a?)` and `1 | path(.[]?)` give nothing, but
the invalid-path errors above are not its own and still raise — `null | path(1 | .a?)` raises
about element `"a"` of `1`, and `path((1, 2) | .[]?)` raises about iterating through `1`.

## The calls

A call in path mode runs a user definition's body, or a jq-source builtin's body, in path mode on
the same pair, its `$` arguments evaluated in value mode on the input and its filter arguments as
closures: `path(def f: .a; f)` is `["a"]`, and `def f(g): g | .a; path(f(.b))` is `["b", "a"]`.
A builtin with a `paths` generator of its own uses it (`getpath` below; `first`, `last`, `limit`,
`recurse` and the rest belong to their own leaves). Any other builtin follows the identity rule.

`E as P | Q` runs `E` in value mode for the bindings and `Q` in path mode on the input's pair:
`path(. as $x | .a)` is `["a"]`, and `path(.[] as $x | .)` on `[1, 2]` is `[]`, `[]`. An error of
`E`, or of a `$` argument, propagates as a value-mode error: `path((1 | .a) as $x | .)` raises
`Cannot index number with string ("a")`.

## The builtins

`path(f)` yields the paths of `f`'s outputs, raising the result error above for a non-path.

`getpath(p)` is the value at one path array, walking it with `.[key]` at each step, so
`getpath(["a", "b"])` on `{"a": {"b": 5}}` is `5`, `getpath([])` is the input, and an absent key
gives `null`. A path that is not an array raises `Path must be specified as an array`, and a path
longer than 10000 components raises `Path too deep`. In path mode it appends the array to the
input's path: `path(getpath(["a", "b"]))` is `["a", "b"]`, `path(.a | getpath(["b"]))` is
`["a", "b"]`, and `path(getpath([]))` is `[]`; on a non-path it yields a non-path, so
`path({"a": 1} | getpath(["a"]))` raises with result `1`.

`paths` yields every path but the input's own, in recurse order — a container before its children,
children in key order — so `[paths]` on `[1, [[], {"a": 2}]]` is
`[[0], [1], [1, 0], [1, 1], [1, 1, "a"]]`, and on `{}` or `1` it is `[]`. `paths(f)` runs `f` on
every value recurse yields, the input included, and yields a path once for each truthy output, the
input's own never: `[paths(. > 1)]` on `[1, 2, 3]` is `[[1], [2]]`, `[paths(true, true)]` on `[1]`
is `[[0], [0]]`, and `[paths(error)]` on `[1]` raises `[1]`, the filter's error on the input.

## Where this design parts from jq 1.8.2

A value identical to the input's keeps the input's path even when jq would not (its
`jv_identical` compares numbers by pointer), so `path(.a | 1)` on `{"a": 1}` gives `[["a"]]`
here and raises in jq, and `1 | path(1)` gives `[[]]` here and raises there. And a
destructuring pattern never moves the path: only `reduce` and `foreach` keep a path state of
their own, so `. as $d | path([] | $d | .a)` raises here where jq gives `["a"]`. (Array and
object patterns themselves are L24's, not yet landed.)
