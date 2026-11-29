# L28-setpath-del

`setpath/2`, `delpaths/1`, `del/1` and `pick/1`: update, delete and select by a path
array, on top of L26-paths' `getPath` and `pathsOf` (DESIGN.md "Path mode").

## What it is

`src/eval/setpath.js` registers the four builtins and exports the shared helpers
`setPath(value, path, x)` and `deletePaths(value, paths)` for the leaves below it
(L29-update). All four builtins have no `paths` property, so in path mode they
follow the identity rule: `path(setpath(...))`, `path(delpaths(...))`,
`path(del(...))` and `path(pick(...))` raise
`Invalid path expression with result ...`, as jq does.

- `setpath(path; value)` is an `fn` builtin: one output per (path, value) tuple.
  An empty path returns the value. A string key on an object (missing keys grow a
  `null` intermediate), a number key on an array (truncated toward zero, negative
  from the end, extended with `null`s), and either on `null` builds a fresh
  container. Anything else raises the same `Cannot index <type> with <type>
  (<key>)` as `getpath`. An array key on an array raises
  `Cannot update field at array index of array`. A NaN index on an array or `null`
  raises `Cannot set array element at NaN index`; an index at or above 2147483647
  raises `Array index too large` (this covers `infinite` and `1e300`); a negative
  out-of-bounds index raises `Out of bounds negative array index`. A slice element
  takes the slice through `indexValue`, runs the rest of the path on it and
  splices the result back; a leaf slice needs an array value
  (`A slice of an array can only be assigned another array`), a string slice can
  never be updated (`Cannot update string slices`, raised only after the rest of
  the path succeeds), and a `null` slice returns the new value as-is. A non-array
  path raises `Path must be specified as an array`.
- `delpaths(paths)` is an `fn` builtin. Validation runs in order: a non-array
  argument raises `Paths must be specified as an array`, an inner non-array path
  raises `Path must be specified as array, not <type>`, and only then does an
  empty path return `null`; an empty list returns the value unchanged. Deletion is
  grouped by first element and recursive: a leaf in a group deletes its whole
  subtree, so deeper paths below it are never evaluated (and never raise); deep
  groups run before leaf groups, in longest-path-first then `jv_cmp` order. At one
  array node all leaf deletions apply simultaneously as a union of indices, the
  indices computed against the array after the deep-group splices. A leaf index is
  `trunc(key)`, then `+len` when the double key is negative, so keys in (-1, 0)
  are no-ops and NaN/`±infinite` are no-ops; descending uses `indexValue`'s
  formula, out of range is a silent no-op. A slice leaf deletes the clamped range;
  a slice in the middle recurses on the slice and splices it back. Wrong-type keys
  raise `Cannot delete <type> field of object` / `Cannot delete <type> element of
  array`, and descending into a string, number or boolean raises
  `Cannot delete fields from <type>`; `null` is a no-op and a missing key is a
  silent no-op.
- `del(f)` is a `gen` builtin: `deletePaths(input, [...pathsOf(...)])`, one output.
- `pick(f)` is a `gen` builtin: it folds `setPath(acc, p, getPath(input, p))` from
  `acc = null`, so `pick(empty)` is `null` and `pick(.[0:2])` on `[1,2,3]` is
  `[1,2]`.

## Where this design parts from jq-1.8.2

The `nan` and `infinite` builtins are L62-ieee's stubs in this tree, so a filter
spelling them raises `spec-jq: not implemented: L62-ieee` before `setpath` or
`delpaths` ever sees the value. The leaf's own behaviour on those values is
verified through the equivalent expressions instead (`1e400` for Infinity,
`(1e400 - 1e400)` for NaN), which the differential test against jq 1.8.2
confirms: `setpath([(1e400 - 1e400)]; 9)` raises `Cannot set array element at NaN
index`, `setpath([1e400]; 9)` raises `Array index too large`, and
`delpaths([[(1e400 - 1e400)]])` leaves the array unchanged.
