# L29-update — update-assignment, map_values

Parents: L28-setpath-del.

## Syntax and builtin

- `|=` builds an `Update` node in `src/eval/update.js`.
- `map_values/1` applies a filter to each array or object value.

## Semantics (jq 1.8.2)

Update assignment evaluates its left side in path mode. For each path, it
applies the right filter to the current value at that path and uses only the
first output. If the filter has no output, the path is deleted. Deletions are
applied together after the path updates. An empty path identifies the whole
input, so `. |= empty` produces `null`.

`map_values(f)` applies `f` independently to each array element or object value,
using only its first output. An element or key is omitted when `f` has no
output. An input that is neither an array nor an object raises `Cannot iterate
over` before its filter runs. Values are rebuilt rather than mutated.

## Errors

Path evaluation, indexing, update and filter errors propagate with the messages
provided by the corresponding path and setpath operations. `map_values` on an
array or object propagates the first error raised while evaluating its filter.
On another input type it raises `Cannot iterate over <type> (<value>)` before
the filter runs.
