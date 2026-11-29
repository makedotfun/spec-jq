# L26-paths

Path expressions: `path(f)`, `getpath(p)`, `paths` and `paths(f)`, and path mode for `.`, `|`, `,`,
access, slices, iteration, calls, `as` and def (DESIGN.md "Path mode").

## What it is

In path mode every output is a pair `{path, value}`: `path` an array of keys (numbers, strings, and
`{start, end}` objects for slices), or `null` when the output is no path of the input. `src/eval/paths.js`
registers the path-mode evaluators of `Identity`, `Pipe`, `Comma`, `Index`, `Slice`, `Iterate`, `Call`,
`FuncDef` and `Bind`, the builtins `path/1`, `getpath/1`, `paths/0` and `paths/1`, and exports the shared
helpers `getPath(value, path)` and `pathsOf(node, value, env)` for the leaves below it (L28-setpath-del,
L29-update).

- `path(f)` runs `f` in path mode on the input and yields each path; a non-path output raises
  `Invalid path expression with result <value>`.
- An index, a slice or an iteration over a non-path raises
  `Invalid path expression near attempt to access element <key> of <value>` or
  `Invalid path expression near attempt to iterate through <value>`. A step's own error (for example
  `Cannot index number ...`) still propagates, and an optional step (`?`) drops only its own error.
- The key (or the slice bounds, the start outermost) runs on the input before the term, as in value mode.
- A call runs a user definition's (or a filter parameter's) body in path mode, a jq-source builtin's body
  likewise, a builtin with a `paths` generator through it, and any other builtin through the identity rule:
  its value-mode outputs keep the input's path when identical to the input's value.
- A binder (`E as P | Q`) runs its source in value mode, binds each output's value, and runs its body in
  path mode on the binder's own pair, not the source's.
- `getpath` walks one path array with `indexValue`, so a missing step is `null` and a mistyped one raises
  the indexing error; a non-array path raises `Path must be specified as an array`. In path mode it yields
  the input's path plus its argument.
- `paths` walks every value below the input, depth-first, root first, and yields every non-empty path;
  `paths(f)` evaluates `f` on each value (root included) and yields the path once per truthy output.

## Where this design parts from jq-1.8.2

Strings and numbers compared by identity in path mode: jq compares a number by pointer, so
`1 | path(1)` raises there, where this design gives `[]`. The hidden cases never look (DESIGN.md
"Out of scope").
