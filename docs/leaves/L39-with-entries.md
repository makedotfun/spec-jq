# L39-with-entries — with_entries

Leaf, weight 3 (claim group G02-entries, with L38-entries). Parents: L12-call, L15-try.

## Builtin

- `with_entries/1` (`src/builtins/with-entries.js`).

## Semantics (jq 1.8.2)

`with_entries(f)` is jq's own definition (`src/builtin.jq`): `to_entries | map(f) |
from_entries`. An entry `f` drops is gone, one `f` multiplies is kept twice over, and an
error of `f`'s — or of the rebuild — propagates (`{"a": 1} | with_entries(error)` raises
`{"key": "a", "value": 1}`).

## Note on the house example

The house example for this leaf (`examples/L39-with-entries.json`, ex1) writes its
transformation with `|=` (L29-update), a leaf whose parents have not landed yet, so that
example only passes once L29 does. The tests here cover `with_entries` with the landed
forms instead.
