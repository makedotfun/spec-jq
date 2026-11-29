# L56-walk — walk/1

Parents: L12-call, L08-collections.

## Builtins

- `walk/1` (`src/builtins/walk.js`).

## Semantics (jq 1.8.2)

`walk(f)` walks a value bottom-up and applies `f` to every node, the leaves first. jq 1.8.2
defines it in jq (`src/builtin.jq`) with its object branch as `map_values(w)`; `map_values` is
L29-update, still a stub on this tree, and the object branch is not the older `reduce` def
either — the two differ where `f` yields more than one output. jq's `|=` takes the *first*
output of an update (`.a |= (1,2)` is `{"a":1}`) and an empty update deletes the key, while
`reduce` keeps the *last* output, so `[walk(.,1)]` on `{"x":0}` is `[{"x":0},1]` in jq and
`[{"x":1},1]` under `reduce`. This leaf is therefore a `gen` builtin that follows the
`map_values` reading directly:

- an object takes the first output of the walk on each value, and an empty walk deletes the
  key;
- an array takes every output of the walk on each element;
- `f` then runs on the rebuilt node, with all of its outputs.

A `gen` builtin has no path mode of its own; `path(walk(f))` waits on L26-paths, as it does for
every builtin written outside jq source (DESIGN.md "Builtins").
