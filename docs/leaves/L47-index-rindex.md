# L47-index-rindex — index, rindex

Claim group G05-indices. Parents: L12-call, L06-access.

## Builtins

- `index/1`, `rindex/1` (`src/builtins/index-rindex.js`, through `indicesValue` in
  `src/builtins/indices.js`).

## Semantics (jq 1.8.2)

jq defines both through `indices` (`src/builtin.jq` at tag `jq-1.8.2`):

- `index(s)` is `indices(s) | .[0]`: the first position where `s` occurs, or `null`
  where it does not occur.
- `rindex(s)` is `indices(s) | .[-1:][0]`: the last position where `s` occurs, or `null`
  where it does not occur. It is the slice form, not `.[ -1 ]`: `{"a":1} | rindex("a")`
  raises `Cannot index number with object ({"start":-1,"end":null})`, where `.[ -1 ]`
  would say `with number (-1)`; `{"a":"xyz"} | rindex("a")` raises `Cannot index string
  with number (0)`, because the slice of `"xyz"` succeeds and its `[0]` does not.

Both go through L06-access's `indexValue` and `sliceValue`, so every error is
`jv_get`'s, letter for letter.

## Errors

- `Cannot index <type> with <type> (<key>)`, e.g. `{"a":1} | index("a")` raises
  `Cannot index number with number (0)`, and `{"a":true} | index("a")` raises
  `Cannot index boolean with number (0)`.
- A `null` input answers `null`, and an object input whose key is absent answers `null`
  (`{"a":1} | index("b")` gives `null`).
