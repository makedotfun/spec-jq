# L43-min-max — min, max, min_by(f) and max_by(f)

`min` and `max` answer the least and greatest element of an array by jq's total order (L11-compare),
or `null` of an empty array. `min_by(f)` and `max_by(f)` first take the keys `map([f])` — one array
of f's outputs per element — and answer the element whose key is least or greatest, compared
lexicographically. Ties keep the first element for `min` and the last for `max`: min updates only
on a strictly smaller key, max on a greater-or-equal one. An element whose f yields nothing has
the empty key `[]`, which is less than every non-empty key.

Reference: jq-1.8.2 `src/builtin.c` `f_min`, `f_max`, `f_min_by_impl`, `f_max_by_impl` and
`minmax_by`, `src/builtin.jq` `def min_by(f): _min_by_impl(map([f]));` (and `max_by` likewise).

## Errors

- `min` and `max` take the input as both values and keys, so a non-array fails as
  `<type> (<value>) and <type> (<value>) cannot be iterated over`, with the input twice.
- `min_by(f)` and `max_by(f)` first take the keys, so a non-iterable input fails there:
  `Cannot iterate over <type> (<value>)`. An object input takes its values' keys, then fails as
  `object (<value>) and array (<keys>) cannot be iterated over`.
- A comparison past jq's depth raises `Comparison too deep`.

The shared ordering work lives in `src/builtins/sort/sort-keys.js`, used by the whole G03-sorting
group (L40, L41, L42, L43).
