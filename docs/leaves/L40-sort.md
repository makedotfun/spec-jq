# L40-sort — sort and sort_by(f)

`sort` orders an array by jq's total order (L11-compare). `sort_by(f)` orders by the keys
`map([f])`: one array of f's outputs per element, compared lexicographically, so a key of
several outputs sorts by the first, then the second, and so on. The sort is stable: equal keys
keep their order. An element whose f yields nothing has the empty key `[]`.

Reference: jq-1.8.2 `src/builtin.c` `f_sort` and `f_sort_by_impl`, `src/builtin.jq`
`def sort_by(f): _sort_by_impl(map([f]));`, `src/jv_aux.c` `jv_sort` and `sort_items`.

## Errors

- `sort` on a non-array: `<type> (<value>) cannot be sorted, as it is not an array`.
- `sort_by(f)` first takes the keys, so a non-iterable input fails there:
  `Cannot iterate over <type> (<value>)`. An object input takes its values' keys, then fails the
  `_impl` check: `object (<value>) and array (<keys>) cannot be sorted, as they are not both arrays`.
- A comparison past jq's depth raises `Comparison too deep`.

The shared ordering work lives in `src/builtins/sort/sort-keys.js`, used by the whole G03-sorting
group (L40, L41, L42, L43).
