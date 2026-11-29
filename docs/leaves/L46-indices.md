# L46-indices — indices

Claim group G05-indices. Parents: L12-call, L06-access.

## Builtins

- `indices/1` (`src/builtins/indices.js`).

## Semantics (jq 1.8.2)

jq's `indices(i)` is a search on strings and arrays, and `jv_get` everywhere else
(`src/builtin.c`, `src/jv.c` at tag `jq-1.8.2`):

- On a string, with a string needle: the code point offsets where the needle occurs,
  overlapping, in order (`"aaa" | indices("aa")` gives `[0, 1]`, `"🇬🇧oo" |
  indices("o")` gives `[2, 3]`). An empty needle matches nowhere (`"abc" |
  indices("")` gives `[]`).
- On an array, with an array needle: the positions where the needle occurs as a run of
  elements, overlapping, under jq's `==` (`[1, 1, 1] | indices([1, 1])` gives `[0, 1]`,
  `[[1, 2]] | indices([1, 2])` gives `[]`: the needle's elements are `1` and `2`, not
  `[1, 2]`). An empty needle matches nowhere.
- On an array, with any other needle: the positions of the elements equal to it
  (`[1, 2, 3, 2] | indices(2)` gives `[1, 3]`, `[{"a":1,"b":2}] |
  indices({"b":2,"a":1})` gives `[0]`).
- Everywhere else it is `jv_get` (L06-access): on an object it answers the value at the
  key, or `null` where the key is absent; on `null` it answers `null` for a string,
  number or object key; on a number or a boolean it raises `jv_get`'s error, as it does
  on a string input with a non-string needle.

## Errors

- `<type> (<value>)` and `Cannot index <type> with <type> (<key>)`, both from L06-access's
  `indexValue`, e.g. `1 | indices("a")` raises `Cannot index number with string ("a")`,
  and `{"a":1} | indices(1)` raises `Cannot index object with number (1)`.
