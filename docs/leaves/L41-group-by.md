# L41-group-by — group_by(f)

`group_by(f)` takes the keys `map([f])` — one array of f's outputs per element — sorts the
elements by key (stable), then groups consecutive elements with equal keys (jq's `==`). The
groups come in sorted key order, and the elements inside a group keep their order. An element
whose f yields nothing has the empty key `[]`, so with `group_by(empty)` the whole input is one
group, in its own order.

Reference: jq-1.8.2 `src/builtin.jq` `def group_by(f): _group_by_impl(map([f]));`,
`src/builtin.c` `f_group_by_impl`, `src/jv_aux.c` `jv_group`.

## Errors

`group_by(f)` first takes the keys, so a non-iterable input fails there:
`Cannot iterate over <type> (<value>)`. An object input takes its values' keys, then fails the
`_impl` check: `object (<value>) and array (<keys>) cannot be sorted, as they are not both arrays`.
A comparison past jq's depth raises `Comparison too deep`; an equality check past it raises
`Equality check too deep`.

The shared ordering work lives in `src/builtins/sort/sort-keys.js`, used by the whole G03-sorting
group (L40, L41, L42, L43).
