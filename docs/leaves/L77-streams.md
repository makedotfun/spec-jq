# L77-streams

`tostream`, `fromstream(f)` and `truncate_stream(f)`.

## Semantics (jq 1.8.2)

jq's own definitions (src/builtin.jq) are the spec. `tostream` is `path(def r: (.[]?|r), .; r)`
followed by a reduce that keeps only its final accumulator, so each path yields one item: the pair
itself for a leaf or an empty container, and the path of the container's last child for a container.
The paths come in post-order, leaves first, so the items are the leaves in depth-first order, then one
marker per container, innermost first (`[1,[2,[3,4]]] | tostream` gives `[[0],1]`, `[[1,0],2]`,
`[[1,1,0],3]`, `[[1,1,1],4]`, `[[1,1,1]]`, `[[1,1]]`, `[[1]]`). Object keys stream in insertion order.

`fromstream(f)` rebuilds a value from the stream `f` produces: it keeps `{x, e}` state, resets it
when the previous item emitted, sets `.e` when a pair's path is empty or a marker's path has length
one, and emits `.x` only then — so only a root pair or a length-1 marker yields, and an emit resets
the state for the next item. Its setpath is this leaf's own (`setPath` in `streams.js`): it clones
along the path, creates containers from null by the next key's kind, extends arrays with nulls, and
splices slice keys. A pair whose path is not an array (and not null) raises jq's add error, because
the definition adds `["x"]` to it.

`truncate_stream(f)` takes its depth from its input and runs the stream on null: each item whose
path is longer than the depth has its first `$n` path components dropped (a slice, so a fractional
depth truncates and a negative one counts from the end), and items whose path goes empty are dropped.
`length` here is jq 1.8.2's: null is 0, a number its absolute value.

## Exports

- `setPath(value, path, x)` — jq's setpath, private to this leaf; L28-setpath-del has not landed, so
  no shared setpath exists yet. No path-mode evaluator is registered here; `path(tostream)` raises
  jq's "Invalid path expression with result ..." error through the identity rule, as jq does.
