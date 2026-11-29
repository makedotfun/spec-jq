# L42-unique — unique and unique_by(f)

`unique` sorts the elements themselves and drops consecutive equal ones, keeping the first of
each run. `unique_by(f)` first takes the keys `map([f])` — one array of f's outputs per element —
then does the same by key. Equality is jq's `==` (L11-compare).

Reference: jq-1.8.2 `src/builtin.c` `f_unique` and `f_unique_by_impl`, `src/builtin.jq`
`def unique_by(f): _unique_by_impl(map([f]));`, `src/jv_aux.c` `jv_unique`. Note that jq-1.7
defined `unique` as `group_by(.) | map(.[0])`; jq-1.8.2 made it a C builtin, so a non-array
input fails as below, not with `Cannot iterate over`.

## Errors

- `unique` on a non-array: `<type> (<value>) cannot be sorted, as it is not an array`.
- `unique_by(f)` first takes the keys, so a non-iterable input fails there:
  `Cannot iterate over <type> (<value>)`. An object input takes its values' keys, then fails the
  `_impl` check: `object (<value>) and array (<keys>) cannot be sorted, as they are not both arrays`.
- A comparison past jq's depth raises `Comparison too deep`; an equality check past it raises
  `Equality check too deep`.

The shared ordering work lives in `src/builtins/sort/sort-keys.js`, used by the whole G03-sorting
group (L40, L41, L42, L43).
